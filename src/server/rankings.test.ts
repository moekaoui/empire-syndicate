import { describe, expect, it } from 'vitest'
import { createEconomy, cycleMs } from '../domain/economy'
import { dayMs } from '../domain/management'
import { financialSummary, transact } from '../simulation/actions'
import { calculateStandings } from './rankings'

const now = 1_800_057_600_000
const seed = 73
const host = { playerId: '100', displayName: 'Foundry Host', host: true, cash: 2_500_000, settledAt: now, snapshot: null }
const guest = { ...host, playerId: '200', displayName: 'Foundry Guest', host: false }

describe('world standings', () => {
  it('ranks all four metrics independently and assigns equal positions for equal scores', () => {
    const snapshot = createEconomy(now)
    snapshot.management.marketSeed = seed
    snapshot.finance.revenue = 100_000
    snapshot.finance.purchases = 110_000
    const withSite = transact(snapshot, now, { kind: 'construct', plot: 'north-yard', business: 'logging' }).state
    const players = calculateStandings([guest, { ...host, snapshot: withSite }, { ...guest, playerId: '300' }], now, seed)
    expect(players.map(player => player.ranks.netWorth)).toEqual([1, 1, 3])
    expect(players.find(player => player.host)).toMatchObject({
      size: 1, revenue: 100_000, profit: -10_000, ranks: { netWorth: 3, size: 1, revenue: 1, profit: 3 },
    })
    expect(players.find(player => player.host)).not.toHaveProperty('snapshot')
    expect(players.find(player => player.host)).not.toHaveProperty('cash')
  })

  it('uses the same capped settlement and calendar debt on an inactive estate without persisting it', () => {
    const started = now - dayMs * 7
    const state = createEconomy(started)
    state.management.marketSeed = seed
    const loaned = transact(state, started, { kind: 'borrow', amount: 300_000, term: 3 }).state
    const snapshot = transact(loaned, started, { kind: 'construct', plot: 'north-yard', business: 'logging' }).state
    const before = structuredClone(snapshot)
    const [projected] = calculateStandings([{ ...host, settledAt: started, snapshot }], now, seed)
    const settled = transact(snapshot, now, undefined, undefined, true)
    expect(projected?.netWorth).toBe(financialSummary(settled.state, now).netWorth)
    expect(settled.produced + settled.skipped).toBe(dayMs / cycleMs)
    expect(settled.state.management.loan).toBeNull()
    expect(snapshot).toEqual(before)
  })
})
