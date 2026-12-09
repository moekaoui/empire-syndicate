import { describe, expect, it } from 'vitest'
import { createEconomy, cycleMs, getBusiness, offlineCapMs } from '../domain/economy'
import type { Economy } from '../domain/economy'
import { expansionPlots } from '../domain/empire'
import { automationMs, capacity, createSite, dayMs, defaultRule, recoveryCash } from '../domain/management'
import { financialSummary, transact } from './actions'
import type { Action } from './actions'
import { distress } from './banking'
import { marketQuote } from './market'
import { inspectSite, repairCost } from './site'

const now = 1_800_057_600_000
const plot = 'central-works'

function run(state: Economy, action: Action, at = now) {
  const result = transact(state, at, action)
  expect(result.error).toBeUndefined()
  return result.state
}

function logging() {
  return run(createEconomy(now), { kind: 'construct', business: 'logging', plot })
}

describe('workforce, equipment and analytics', () => {
  it('trades a lower wage bill for less output and lets higher wages improve productivity', () => {
    const standard = logging()
    let reduced = run(standard, { kind: 'staff', plot, staffing: 50, wageRate: 85, autoRepair: false })
    let premium = run(standard, { kind: 'staff', plot, staffing: 125, wageRate: 115, autoRepair: true })
    reduced = transact(reduced, now + cycleMs).state
    premium = transact(premium, now + cycleMs).state
    expect(reduced.inventory.logs).toBeLessThan(getBusiness('logging').output.quantity)
    expect(premium.inventory.logs).toBeGreaterThan(getBusiness('logging').output.quantity)
    expect(reduced.finance.wages).toBeLessThan(getBusiness('logging').operating.wages)
    expect(premium.finance.wages).toBeGreaterThan(getBusiness('logging').operating.wages)
    expect(premium.management.sites[plot]?.condition).toBeLessThan(reduced.management.sites[plot]?.condition ?? 0)
  })

  it('blocks broken equipment, bills repair, and can restart a business', () => {
    const state = logging()
    state.management.sites[plot] = { ...createSite(), condition: 199, autoRepair: false }
    const building = state.buildings[plot]!
    const site = state.management.sites[plot]!
    expect(inspectSite(state, building, site, now).status.kind).toBe('condition')
    const blocked = transact(state, now + cycleMs)
    expect(blocked.skipped).toBe(1)
    const restored = run(blocked.state, { kind: 'repair', plot }, now + cycleMs)
    expect(restored.cashCents).toBe(state.cashCents - repairCost(building, site))
    expect(restored.management.sites[plot]?.condition).toBe(1000)
    expect(restored.management.ledger.at(-1)?.kind).toBe('repair')
    expect(transact(restored, now + cycleMs * 2).state.inventory.logs).toBeGreaterThan(0)
  })

  it('repairs only when a cycle can complete and groups operating entries by site and hour', () => {
    const empty = run(createEconomy(now), { kind: 'construct', plot, business: 'sawmill' })
    empty.management.sites[plot] = { ...createSite(), condition: 450 }
    const first = transact(empty, now + cycleMs)
    expect(first.state.management.sites[plot]?.condition).toBe(450)
    expect(first.state.finance.maintenance).toBe(0)
    const timber = run(first.state, { kind: 'buy', resource: 'logs', quantity: 12 }, now + cycleMs)
    const result = transact(timber, now + cycleMs * 3)
    expect(result.produced).toBe(2)
    expect(result.state.management.ledger.filter(row => row.kind === 'repair')).toHaveLength(1)
    expect(result.state.management.ledger.filter(row => row.kind === 'operations')).toHaveLength(1)
    const analytics = result.state.management.sites[plot]?.stats
    expect(analytics).toMatchObject({ attempted: 3, completed: 2, produced: 12 })
    expect(analytics?.maintenance).toBeGreaterThan(getBusiness('sawmill').operating.maintenance * 2)
    const saleTime = now + cycleMs * 3
    const sold = run(result.state, { kind: 'sell', resource: 'lumber', quantity: 8 }, saleTime)
    expect(sold.management.sites[plot]?.stats.sales).toBe(8 * marketQuote('lumber', saleTime).sell)
    expect(sold.management.origin.lumber?.[plot]).toBe(4)
  })

  it('keeps purchases out of site sales and clears provenance when a business is demolished', () => {
    let state = logging()
    state = run(state, { kind: 'buy', resource: 'logs', quantity: 2 })
    state = run(state, { kind: 'sell', resource: 'logs', quantity: 2 }, now + cycleMs)
    expect(state.management.sites[plot]?.stats.sales).toBe(0)
    state = run(state, { kind: 'demolish', plot }, now + cycleMs)
    expect(state.management.origin.logs?.[plot]).toBeUndefined()
    expect(state.inventory.logs).toBe(6)
  })
})

describe('electricity', () => {
  it('uses external electricity at the buy quote or blocks if grid backup is disabled', () => {
    const state = logging()
    const external = transact(state, now + cycleMs)
    expect(external.state.finance.electricity).toBe(marketQuote('energy', now + cycleMs).buy)
    const noGrid = run(state, { kind: 'policies', allowGrid: false, cashReserve: 0 })
    const result = transact(noGrid, now + cycleMs)
    expect(result.produced).toBe(0)
    expect(result.state.cashCents).toBe(state.cashCents)
    expect(inspectSite(noGrid, noGrid.buildings[plot]!, createSite(), now).status).toMatchObject({ kind: 'power', quantity: 1 })
  })

  it('generates internal electricity from coal and supplies a later plot', () => {
    let state = logging()
    state = run(state, { kind: 'construct', plot: 'north-yard', business: 'powerPlant' })
    state = run(state, { kind: 'policies', allowGrid: false, cashReserve: 0 })
    state = run(state, { kind: 'buy', resource: 'coal', quantity: 5 })
    const result = transact(state, now + cycleMs)
    expect(result.produced).toBe(2)
    expect(result.state.inventory).toMatchObject({ energy: 6, coal: 0, logs: 6 })
    expect(result.state.finance.electricity).toBe(0)
    expect(result.state.management.origin.energy?.['north-yard']).toBe(6)
  })
})

describe('land and banking', () => {
  it('unlocks plots in price order, requires affordability, and extends storage', () => {
    const industrial = createEconomy(now)
    const first = expansionPlots[0]
    const second = expansionPlots[1]
    expect(transact(industrial, now, { kind: 'land', plot: second.id }).error).toMatch(/next plot/)
    expect(transact(industrial, now, { kind: 'construct', plot: first.id, business: 'logging' }).error).toMatch(/Purchase/)
    expect(transact({ ...industrial, cashCents: 0 }, now, { kind: 'land', plot: first.id }).error).toMatch(/cash/)
    let state = run(industrial, { kind: 'land', plot: first.id })
    expect(state.cashCents).toBe(industrial.cashCents - first.price)
    expect(state.selectedPlotId).toBe(first.id)
    expect(capacity(state.management.extraPlots)).toBe(600)
    state = run(state, { kind: 'buy', resource: 'grain', quantity: 600 })
    expect(state.inventory.grain).toBe(600)
    expect(expansionPlots.every((item, i) => i === 0 || item.price > (expansionPlots[i - 1]?.price ?? 0))).toBe(true)
  })

  it('charges an origination fee and collects simple daily interest and amortized principal', () => {
    let state = run(createEconomy(now), { kind: 'borrow', amount: 300_000, term: 3 })
    expect(state.cashCents).toBe(2_794_000)
    expect(financialSummary(state, now).debt).toBe(300_000)
    expect(financialSummary(state, now).netWorth).toBe(2_494_000)
    expect(transact(state, now, { kind: 'borrow', amount: 300_000, term: 3 }).error).toMatch(/existing loan/)
    state = transact(state, now + dayMs).state
    expect(state.management.loan?.principal).toBe(200_000)
    expect(state.management.ledger.at(-1)?.amount).toBe(-100_000)
    expect(state.cashCents).toBe(2_691_000)
    state = transact(state, now + dayMs * 2).state
    expect(state.management.interestPaid).toBe(11_000)
    state = transact(state, now + dayMs * 3).state
    expect(state.management.loan).toBeNull()
    expect(state.management.interestPaid).toBe(12_000)
  })

  it('records a missed payment once, permits manual catch-up and can pay off early', () => {
    const borrowed = run(createEconomy(now), { kind: 'borrow', amount: 300_000, term: 3 })
    const first = transact({ ...borrowed, cashCents: 0 }, now + dayMs).state
    expect(first.management.loan).toMatchObject({ principal: 300_000, duePrincipal: 100_000, interestDue: 3000, missed: 1 })
    expect(transact(first, now + dayMs).state).toBe(first)
    expect(transact(first, now + dayMs, { kind: 'repay', full: false }).error).toMatch(/cash/)
    const caughtUp = run({ ...first, cashCents: 500_000 }, { kind: 'repay', full: false }, now + dayMs)
    expect(caughtUp.management.loan).toMatchObject({ principal: 200_000, duePrincipal: 0, interestDue: 0, missed: 0 })
    expect(run(caughtUp, { kind: 'repay', full: true }, now + dayMs).management.loan).toBeNull()
  })

  it('caps bank settlement during a long absence and will not reapply a due event', () => {
    const state = run(createEconomy(now), { kind: 'borrow', amount: 300_000, term: 3 })
    const later = now + offlineCapMs * 5
    const settled = transact(state, later)
    expect(settled.state.management.loan?.principal).toBe(200_000)
    expect(settled.capped).toBe(true)
    expect(transact(settled.state, later).state).toBe(settled.state)
  })

  it('recovers an insolvent estate without retaining assets or allowing repeated grants', () => {
    let state = logging()
    state = run(state, { kind: 'land', plot: expansionPlots[0].id })
    state = run(state, { kind: 'borrow', amount: 800_000, term: 3 })
    state = transact({ ...state, cashCents: 0 }, now + dayMs).state
    expect(distress(state, now + dayMs)).toMatch(/Overdue debt/)
    state = run(state, { kind: 'recover' }, now + dayMs)
    expect(state.cashCents).toBe(recoveryCash)
    expect(state.management).toMatchObject({ loan: null, recoveries: 1, extraPlots: 0 })
    expect(state.buildings).toEqual({})
    expect(state.management.ledger.at(-1)?.kind).toBe('recovery')
    expect(transact(state, now + dayMs, { kind: 'recover' }).error).toBeDefined()
    expect(run(state, { kind: 'construct', plot, business: 'logging' }, now + dayMs).cashCents).toBeGreaterThan(0)
  })

  it('offers recovery for an empty estate that cannot afford a new business', () => {
    const stranded = { ...createEconomy(now), cashCents: 50 }
    expect(distress(stranded, now)).toMatch(/too low/)
    expect(run(stranded, { kind: 'recover' }).cashCents).toBe(recoveryCash)
  })
})

describe('automatic resource orders', () => {
  it('sells surplus before restocking and respects the cash reserve', () => {
    let state = createEconomy(now)
    state.inventory.grain = 480
    state.cashCents = 20_000
    state = run(state, { kind: 'policies', allowGrid: true, cashReserve: 100_000 })
    state = run(state, { kind: 'rule', resource: 'grain', rule: { ...defaultRule, sellEnabled: true, sellAbove: 10 } })
    state = run(state, { kind: 'rule', resource: 'logs', rule: { ...defaultRule, buyEnabled: true, buyBelow: 50 } })
    const result = transact(state, now + automationMs)
    expect(result.state.inventory).toMatchObject({ grain: 10, logs: 50 })
    expect(result.state.management.ledger.map(row => row.description)).toEqual(['Freight · grain', 'Auto Sold grain', 'Auto Bought logs'])
    const reserve = { ...state, cashCents: 100_000, inventory: { ...state.inventory, grain: 0 } }
    expect(transact(reserve, now + automationMs).state.inventory.logs).toBe(0)
  })

  it('preserves spending already used when a rule is edited and resets the cap on the next day', () => {
    const tick = now + automationMs
    const price = marketQuote('logs', tick).buy
    const rule = { ...defaultRule, buyEnabled: true, buyBelow: 50, dailyLimit: price * 2 }
    let state = run(createEconomy(now), { kind: 'rule', resource: 'logs', rule })
    state = transact(state, tick).state
    expect(state.inventory.logs).toBe(2)
    state = run(state, { kind: 'rule', resource: 'logs', rule }, tick)
    state = transact(state, tick + automationMs).state
    expect(state.inventory.logs).toBe(2)
    expect(state.management.rules.logs?.spent).toBe(price * 2)
    state = transact(state, now + dayMs + automationMs).state
    expect(state.inventory.logs).toBeGreaterThan(2)
  })

  it('rejects overlapping thresholds and prevents duplicate execution at one timestamp', () => {
    const initial = createEconomy(now)
    const invalid = { ...defaultRule, buyEnabled: true, sellEnabled: true, buyBelow: 60, sellAbove: 50 }
    expect(transact(initial, now, { kind: 'rule', resource: 'logs', rule: invalid }).error).toMatch(/threshold/)
    const state = run(initial, { kind: 'rule', resource: 'logs', rule: { ...defaultRule, buyEnabled: true } })
    const result = transact(state, now + automationMs).state
    expect(transact(result, now + automationMs).state).toBe(result)
  })
})
