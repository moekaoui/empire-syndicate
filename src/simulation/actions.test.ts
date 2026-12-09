import { describe, expect, it } from 'vitest'
import {
  businessIds, createEconomy, cycleMs, getBusiness, maxLevel, resourceIds, resources,
  salvageValue, storageCapacity, upgradeCost,
} from '../domain/economy'
import type { Economy } from '../domain/economy'
import { financialSummary, transact } from './actions'
import type { Action } from './actions'
import { marketEpochMs, marketQuote } from './market'
import { projectedMargin } from './production'

const now = 1_800_000_000_000
const plot = 'central-works'
const construct = { kind: 'construct', plot, business: 'logging' } as const

function apply(state: Economy, action: Action, time = now) {
  const result = transact(state, time, action)
  expect(result.error).toBeUndefined()
  return result.state
}

describe('construction and plot actions', () => {
  it.each(businessIds)('constructs %s for its advertised price', business => {
    const initial = createEconomy(now)
    const state = apply(initial, { ...construct, business })
    const cost = getBusiness(business).cost
    expect(state.cashCents).toBe(2_500_000 - cost)
    expect(state.finance.construction).toBe(cost)
    expect(state.buildings[plot]).toEqual({ business, level: 1, paused: false, nextCycleAt: now + cycleMs })
    expect(initial.buildings).toEqual({})
  })

  it('rejects insufficient cash and building on an occupied plot without mutating the snapshot', () => {
    const initial = { ...createEconomy(now), cashCents: getBusiness('logging').cost - 1 }
    expect(transact(initial, now, construct)).toMatchObject({ state: initial, error: 'Insufficient cash for this transaction.' })

    const state = apply(createEconomy(now), construct)
    expect(transact(state, now, { ...construct, business: 'farm' })).toMatchObject({
      state, error: 'This plot already has a business.',
    })
  })

  it('upgrades, pauses, resumes and demolishes with salvage', () => {
    const built = apply(createEconomy(now), construct)
    const upgraded = apply(built, { kind: 'upgrade', plot })
    expect(upgraded.buildings[plot]?.level).toBe(2)
    expect(built.cashCents - upgraded.cashCents).toBe(upgradeCost('logging', 1))

    const paused = apply(upgraded, { kind: 'pause', plot, paused: true })
    expect(transact(paused, now + cycleMs).produced).toBe(0)
    const resumed = apply(paused, { kind: 'pause', plot, paused: false }, now + cycleMs)
    expect(transact(resumed, now + cycleMs * 2 - 1).produced).toBe(0)
    expect(transact(resumed, now + cycleMs * 2).state.inventory.logs).toBe(12)

    const building = resumed.buildings[plot]
    if (!building) throw new Error('Missing building')
    const cleared = apply(resumed, { kind: 'demolish', plot }, now + cycleMs)
    expect(cleared.buildings[plot]).toBeUndefined()
    expect(cleared.cashCents).toBe(resumed.cashCents + salvageValue(building))
    expect(cleared.finance.salvage).toBe(salvageValue(building))
    expect(transact(cleared, now + cycleMs * 2).produced).toBe(0)
  })

  it('rejects unaffordable upgrades and upgrades past level 10', () => {
    const state = apply(createEconomy(now), construct)
    const upgrade = { kind: 'upgrade', plot } as const
    expect(transact({ ...state, cashCents: 0 }, now, upgrade).error).toMatch(/cash/)
    const building = state.buildings[plot]
    if (!building) throw new Error('Missing building')
    const maxed = { ...state, buildings: { [plot]: { ...building, level: maxLevel } } }
    expect(transact(maxed, now, upgrade).error).toMatch(/maximum level/)
  })
})

describe('market transactions', () => {
  it('buys and sells at separate prices with atomic cash, inventory and finance updates', () => {
    const initial = createEconomy(now)
    const quote = marketQuote('logs', now)
    const bought = apply(initial, { kind: 'buy', resource: 'logs', quantity: 8 })
    expect(bought.inventory.logs).toBe(8)
    expect(bought.cashCents).toBe(initial.cashCents - quote.buy * 8)
    expect(bought.finance.purchases).toBe(quote.buy * 8)

    const sold = apply(bought, { kind: 'sell', resource: 'logs', quantity: 5 })
    expect(sold.inventory.logs).toBe(3)
    expect(sold.cashCents).toBe(bought.cashCents + quote.sell * 5)
    expect(sold.finance.revenue).toBe(quote.sell * 5)
    expect(financialSummary(sold, now)).toMatchObject({
      goods: quote.sell * 3,
      expenses: quote.buy * 8,
      profit: quote.sell * 5 - quote.buy * 8,
      netWorth: sold.cashCents + quote.sell * 3,
    })
  })

  it.each([0, -2, 1.5, Infinity, NaN])('rejects invalid quantity %s', quantity => {
    const state = createEconomy(now)
    const result = transact(state, now, { kind: 'buy', resource: 'logs', quantity })
    expect(result.error).toMatch(/positive whole/)
    expect(result.state).toBe(state)
  })

  it('rejects unaffordable buys, oversells, and over-capacity buys', () => {
    const state = { ...createEconomy(now), cashCents: 0 }
    expect(transact(state, now, { kind: 'buy', resource: 'coal', quantity: 1 }).error).toMatch(/cash/)
    expect(transact(state, now, { kind: 'sell', resource: 'coal', quantity: 1 }).error).toMatch(/enough units/)
    expect(transact(state, now, { kind: 'buy', resource: 'coal', quantity: storageCapacity + 1 }).error).toMatch(/space/)
  })

  it('rejects a trade when its execution price is worse than the displayed quote', () => {
    const state = apply(createEconomy(now), { kind: 'buy', resource: 'logs', quantity: 2 })
    const quote = marketQuote('logs', now)
    for (const order of [
      { kind: 'buy', limit: quote.buy - 1 },
      { kind: 'sell', limit: quote.sell + 1 },
    ] as const) {
      const result = transact(state, now, { ...order, resource: 'logs', quantity: 1 })
      expect(result.error).toMatch(/price changed/)
      expect(result.state).toBe(state)
    }
  })

  it('keeps NPC stock unlimited and prices unaffected by transactions', () => {
    let state = createEconomy(now)
    const quote = marketQuote('logs', now)
    for (let i = 0; i < 4; i++) {
      state = apply(state, { kind: 'buy', resource: 'logs', quantity: storageCapacity })
      expect(state.inventory.logs).toBe(storageCapacity)
      state = apply(state, { kind: 'sell', resource: 'logs', quantity: storageCapacity })
    }
    expect(state.finance.purchases).toBe(4 * storageCapacity * quote.buy)
  })

  it('quotes bounded, deterministic, changing prices with a positive spread', () => {
    for (const id of resourceIds) {
      const quotes = new Set<number>()
      const base = resources[id].price
      for (let epoch = 0; epoch < 60; epoch++) {
        const time = now + epoch * marketEpochMs
        const quote = marketQuote(id, time)
        expect(marketQuote(id, time + marketEpochMs - 1)).toEqual(quote)
        expect(quote.buy).toBeGreaterThan(quote.sell)
        expect(quote.buy).toBeLessThanOrEqual(Math.ceil(base * 1.06 * 1.06))
        expect(quote.sell).toBeGreaterThanOrEqual(Math.floor(base * .94 * .94))
        quotes.add(quote.buy)
      }
      expect(quotes.size).toBeGreaterThan(5)
    }
  })

  it('supports profitable raw and processing strategies across sampled market days', () => {
    const meanMargins = businessIds.map(business => {
      let margin = 0
      for (let epoch = 0; epoch < 288; epoch++) {
        margin += projectedMargin({ business, level: 1, paused: false, nextCycleAt: now }, now + epoch * marketEpochMs)
      }
      return margin / 288
    })
    expect(Math.min(...meanMargins)).toBeGreaterThan(4500)
    expect(Math.max(...meanMargins) / Math.min(...meanMargins)).toBeLessThan(1.5)
  })
})
