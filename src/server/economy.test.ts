import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import { businessIds, createEconomy, cycleMs, offlineCapMs, resourceIds } from '../domain/economy'
import { expansionPlots, plots } from '../domain/empire'
import { createSite, dayMs, defaultRule } from '../domain/management'
import { financialSummary, transact } from '../simulation/actions'
import { marketEpochMs, marketQuote } from '../simulation/market'
import { commandSchema } from './command'
import { executeEconomy } from './economy'

const now = 1_800_000_000_000
const worldId = '3872e26a-62f0-4e77-9338-000a8a8c160a'
const requestId = 'a3884633-264d-4b52-a770-3149718adcd5'

describe('competitive adapter', () => {
  it('accepts action inputs and rejects arbitrary state, fractional or unsafe amounts, and disguised fields', () => {
    const valid = { requestId, worldId, action: { kind: 'buy', resource: 'logs', quantity: 5 } }
    expect(commandSchema.parse(valid)).toEqual(valid)
    for (const field of ['cashCents', 'netWorth', 'now', 'playerId', 'price', 'inventory']) {
      expect(commandSchema.safeParse({ ...valid, [field]: 20 }).success).toBe(false)
      expect(commandSchema.safeParse({ ...valid, action: { ...valid.action, [field]: 20 } }).success).toBe(false)
    }
    for (const quantity of [-3, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(commandSchema.safeParse({ ...valid, action: { ...valid.action, quantity } }).success).toBe(false)
    }
  })

  it('reuses local rules, and world quotes are deterministic, bounded and distinct', () => {
    const snapshot = createEconomy(now - offlineCapMs)
    snapshot.management.marketSeed = 73
    const action = { kind: 'construct', plot: 'north-yard', business: 'logging' } as const
    const expected = transact(snapshot, now, action)
    const actual = executeEconomy({ snapshot, cash: 0, now, settledAt: snapshot.settledAt, seed: 73 }, action)
    expect(actual.empire).toEqual(expected.state)
    expect(actual.netWorth).toBe(financialSummary(expected.state, now).netWorth)
    expect(actual.journal.map(item => item.kind)).toEqual(['capital'])
    const epoch = Math.floor(now / marketEpochMs) * marketEpochMs
    const quotes = (seed: number) => resourceIds.map(id => marketQuote(id, epoch, seed))
    expect(quotes(73)).not.toEqual(quotes(81))
    expect(quotes(73)).toEqual(resourceIds.map(id => marketQuote(id, epoch + marketEpochMs - 1, 73)))
    for (const quote of quotes(73)) expect(quote.buy).toBeGreaterThan(quote.sell)
    const local = createEconomy(now)
    expect(marketQuote('logs', now)).toEqual(marketQuote('logs', now, local.management.marketSeed))
  })

  it('captures each event beyond the UI ledger limit and caps a fully expanded idle estate', () => {
    const started = now - dayMs * 7
    const snapshot = createEconomy(started)
    snapshot.cashCents = 1_000_000_000
    snapshot.management.marketSeed = 44
    snapshot.management.extraPlots = expansionPlots.length
    snapshot.management.landInvestments = expansionPlots.map(plot => plot.price)
    snapshot.management.hubLevel = 5
    for (const [i, plot] of plots.entries()) {
      snapshot.buildings[plot.id] = {
        business: businessIds[i % businessIds.length]!, level: 10, paused: false, nextCycleAt: started + cycleMs,
      }
      snapshot.management.sites[plot.id] = createSite()
    }
    for (const resource of resourceIds) snapshot.management.rules[resource] = {
      ...defaultRule, buyBelow: 100, sellAbove: 160, dailyLimit: 1_000_000, day: 0, spent: 0,
      buyEnabled: true, sellEnabled: true,
    }
    const before = performance.now()
    const result = executeEconomy({ snapshot, cash: snapshot.cashCents, now, settledAt: started, seed: 44 }, null)
    const elapsed = performance.now() - before
    console.info(`11-plot settlement: ${elapsed.toFixed(1)} ms, ${result.offline?.produced} completed, ${result.offline?.skipped} blocked, ${result.journal.length} audit events`)
    expect(result.offline?.capped).toBe(true)
    expect(result.offline!.skipped + result.offline!.produced).toBe(11 * offlineCapMs / cycleMs)
    expect(result.journal.length).toBeGreaterThan(result.empire.management.ledger.length)
    expect(executeEconomy({ snapshot: result.empire, cash: 0, now, settledAt: now, seed: 44 }, null).journal).toEqual([])
    expect(elapsed).toBeLessThan(2500)
  })

  it('cannot skip scheduled competitive debt by staying offline', () => {
    const started = now - dayMs * 7
    const snapshot = createEconomy(started)
    snapshot.management.marketSeed = 44
    const borrowed = transact(snapshot, started, { kind: 'borrow', amount: 300_000, term: 3 }).state
    const result = executeEconomy({ snapshot: borrowed, cash: 0, now, settledAt: started, seed: 44 }, null)
    expect(result.empire.management.loan).toBeNull()
    expect(result.journal.filter(item => item.kind === 'principal')).toHaveLength(3)
    const distressed = { ...borrowed, cashCents: 100 }
    const deferred = executeEconomy({ snapshot: distressed, cash: 0, now, settledAt: started, seed: 44 }, null)
    expect(deferred.empire.management.loan).toMatchObject({ missed: 7, interestDue: 21_000, duePrincipal: 300_000 })
  })
})
