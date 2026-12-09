import { describe, expect, it } from 'vitest'
import { createEconomy, cycleMs, getBusiness, salvageValue, upgradeCost } from '../domain/economy'
import type { Economy } from '../domain/economy'
import { automationMs, capacity, dayMs, defaultRule, hub } from '../domain/management'
import { tuning } from '../domain/tuning'
import { financialSummary, transact } from './actions'
import type { Action } from './actions'
import { creditLimit, distress } from './banking'
import { freightQuote, standardFreight } from './freight'
import { inspectSite, productionPlan } from './site'

const start = 1_800_057_600_000
const plot = 'central-works'

function apply(state: Economy, action: Action, now = start) {
  const { state: next, error } = transact(state, now, action)
  expect(error).toBeUndefined()
  return next
}

describe('freight, brokerage, and logistics infrastructure', () => {
  it('keeps excess sales available, itemizes freight, and gives the same payout for split orders', () => {
    const state = createEconomy(start)
    const limit = standardFreight(state.management, 'steel', start).remaining
    state.inventory.steel = limit + 10
    const estimate = freightQuote(state.management, 'steel', start, limit + 10)
    expect(estimate.overflow).toBe(10)
    const sell = { kind: 'sell', resource: 'steel' } as const
    const all = apply(state, { ...sell, quantity: limit + 10 })
    const standard = apply(state, { ...sell, quantity: limit })
    const split = apply(standard, { ...sell, quantity: 10 })
    expect(all.cashCents).toBe(state.cashCents + estimate.net)
    expect(all.finance.freight).toBe(estimate.fee)
    expect(split.cashCents).toBe(all.cashCents)
    expect(split.inventory.steel).toBe(0)
    expect(split.management.shipments.steel).toEqual({ total: limit, automatic: 0 })
    expect(split.management.ledger.some(row => row.kind === 'freight')).toBe(true)
  })

  it('rejects a stale net payout when concurrent trades have used the standard space', () => {
    const initial = createEconomy(start)
    const limit = standardFreight(initial.management, 'steel', start).remaining
    initial.inventory.steel = limit + 2
    const order = { kind: 'sell', resource: 'steel' } as const
    const displayed = freightQuote(initial.management, 'steel', start, 2)
    const state = apply(initial, { ...order, quantity: limit })
    const result = transact(state, start, { ...order, quantity: 2, minimumProceeds: displayed.net })
    expect(result.error).toMatch(/freight charge changed/)
    expect(result.state).toBe(state)
  })

  it('limits automated dispatch, preserves manual capacity, and cannot refresh routes by toggling rules', () => {
    let state = createEconomy(start)
    state.inventory.steel = 250
    const rule = { ...defaultRule, sellEnabled: true, sellAbove: 0 }
    state = apply(state, { kind: 'rule', resource: 'steel', rule })
    const allowance = standardFreight(state.management, 'steel', start)
    const now = start + automationMs
    state = transact(state, now).state
    expect(state.management.shipments.steel?.automatic).toBe(allowance.automatic)
    expect(standardFreight(state.management, 'steel', now).automatic).toBe(0)
    expect(standardFreight(state.management, 'steel', now).remaining).toBe(allowance.remaining - allowance.automatic)
    state = apply(state, { kind: 'rule', resource: 'steel', rule: { ...rule, sellEnabled: false } }, now)
    state = apply(state, { kind: 'rule', resource: 'steel', rule }, now)
    const resumed = transact(state, now + automationMs).state
    expect(resumed.inventory.steel).toBe(state.inventory.steel)
    expect(standardFreight(resumed.management, 'steel', now + dayMs)).toEqual(allowance)
  })

  it('stops surplus production when brokerage space is used and resumes after daily renewal', () => {
    let state = apply(createEconomy(start), { kind: 'construct', business: 'logging', plot })
    state = apply(state, { kind: 'rule', resource: 'logs', rule: { ...defaultRule, sellEnabled: true, sellAbove: 0 } })
    const limit = standardFreight(state.management, 'logs', start).automatic
    state.management.shipments.logs = { automatic: limit, total: limit }
    const waiting = transact(state, start + cycleMs)
    expect(waiting.skipped).toBe(1)
    expect(waiting.state.cashCents).toBe(state.cashCents)
    expect(inspectSite(state, state.buildings[plot]!, state.management.sites[plot]!, start).status.kind).toBe('freight')
    expect(transact(waiting.state, start + dayMs + cycleMs).produced).toBeGreaterThan(0)
  })

  it('pools freight across resources without making overflow consume another route', () => {
    let state = { ...createEconomy(start), cashCents: 2_500_000 }
    for (const resource of ['steel', 'food', 'lumber'] as const) {
      const available = standardFreight(state.management, resource, start).remaining
      const before = state.management.freightUsed
      state.inventory[resource] = available + 1
      state = apply(state, { kind: 'sell', resource, quantity: available + 1 })
      expect(state.management.shipments[resource]?.total).toBe(available)
      expect(state.management.freightUsed).toBeGreaterThan(before)
      expect(state.management.freightUsed).toBeLessThanOrEqual(hub(0).networkValue)
    }
    expect(standardFreight(state.management, 'ironOre', start).remaining).toBeLessThan(3)
  })

  it('charges for infrastructure once and extends warehouse and freight without discarding current usage', () => {
    let state = createEconomy(start)
    state.inventory.logs = 100
    state = apply(state, { kind: 'sell', resource: 'logs', quantity: 100 })
    const initial = standardFreight(state.management, 'logs', start)
    const built = apply(state, { kind: 'hub', level: 1 })
    expect(built.cashCents).toBe(state.cashCents - hub(1).cost)
    expect(capacity(0, built.management.hubLevel)).toBe(capacity(0) + hub(1).storage)
    expect(standardFreight(built.management, 'logs', start).remaining).toBeGreaterThan(initial.remaining)
    expect(built.management.shipments.logs?.total).toBe(100)
    expect(transact(built, start, { kind: 'hub', level: 1 }).error).toMatch(/next/)
    expect(transact(built, start, { kind: 'hub', level: 2 }).error).toMatch(/cash/)
    expect(financialSummary(built, start).assets).toBe(hub(1).cost / 2)
  })
})

describe('capital, credit and distress', () => {
  it('maintains diminishing throughput gains and increases marginal upgrade prices', () => {
    const { throughputPercent, nextCostPercent } = tuning.upgrades
    const gains = throughputPercent.slice(1).map((value, index) => value - (throughputPercent[index] ?? 0))
    for (let i = 1; i < gains.length; i++) expect(gains[i]).toBeLessThan(gains[i - 1]!)
    for (let i = 1; i < nextCostPercent.length; i++) expect(nextCostPercent[i]).toBeGreaterThan(nextCostPercent[i - 1]!)
    const built = apply(createEconomy(start), { kind: 'construct', plot, business: 'logging' })
    const upgraded = apply(built, { kind: 'upgrade', plot })
    expect(salvageValue(upgraded.buildings[plot]!)).toBe(
      Math.floor((getBusiness('logging').cost + upgradeCost('logging', 1)) / 2))
    expect(upgraded.cashCents).toBeLessThan(built.cashCents)
  })

  it('rounds scaled wages from integer percentages without adding a cent at exact values', () => {
    const state = apply(createEconomy(start), { kind: 'construct', plot, business: 'logging' })
    const building = { ...state.buildings[plot]!, level: 6 }
    const plan = productionPlan(state, building, state.management.sites[plot]!, start)
    expect(plan.costs.wages).toBe(7452)
  })

  it('lets players recover part of a vacant parcel investment without overflowing a smaller warehouse', () => {
    const state = apply(createEconomy(start), { kind: 'land', plot: 'pine-ridge' })
    const release = { kind: 'release-land', plot: 'pine-ridge' } as const
    const full = { ...state, inventory: { ...state.inventory, logs: 501 } }
    expect(transact(full, start, release).error).toMatch(/inventory space/)
    const occupied = apply(state, { kind: 'construct', plot: 'pine-ridge', business: 'logging' })
    expect(transact(occupied, start, release).error).toMatch(/vacant/)
    const sold = apply(state, release)
    expect(sold.management.extraPlots).toBe(0)
    expect(sold.management.landInvestments).toEqual([])
    expect(sold.selectedPlotId).toBe('central-works')
    expect(sold.cashCents).toBeLessThan(createEconomy(start).cashCents)
    expect(sold.finance.salvage).toBe(Math.floor(tuning.landPrices[0] / 2))
  })

  it('bases higher credit on hard assets instead of cash and preserves contractual interest', () => {
    const state = createEconomy(start)
    const limit = creditLimit(state)
    expect(creditLimit({ ...state, cashCents: state.cashCents * 2 })).toBe(limit)
    const built = apply(state, { kind: 'construct', plot, business: 'logging' })
    expect(creditLimit(built)).toBeGreaterThan(limit)
    expect(transact(state, start, { kind: 'borrow', amount: limit + 1, term: 14 }).error).toMatch(/credit limit/)
    const debt = apply(built, { kind: 'borrow', amount: limit, term: 14 })
    const paid = transact(debt, start + dayMs).state
    expect(paid.management.loan?.rateBps).toBe(tuning.bank.ratesBps[14])
    const interest = Math.ceil(limit * tuning.bank.ratesBps[14] / 10_000)
    expect(paid.management.interestPaid - debt.management.interestPaid).toBe(interest)
  })

  it('recognizes trapped stock at its realizable liquidation value and leaves an escape route', () => {
    const state = createEconomy(start)
    state.cashCents = 10
    state.inventory.steel = 50
    expect(distress(state, start)).toBeNull()
    state.management.shipments.steel = { total: standardFreight(state.management, 'steel', start).remaining, automatic: 0 }
    expect(distress(state, start)).toMatch(/too low/)
    const restored = apply(state, { kind: 'recover' })
    expect(restored.cashCents).toBeGreaterThan(getBusiness('logging').cost)
    expect(restored.management.shipments).toEqual({})
    expect(transact(restored, start, { kind: 'recover' }).error).toBeDefined()
  })
})
