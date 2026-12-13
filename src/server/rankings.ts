import { resolveTender } from './tenders'
import type { EconomicEvent } from '../domain/economicEvents'
import { withMarketEvents } from '../simulation/marketState'
import { publishWorldMarket } from './worldMarket'
import type { WorldMarket } from './worldMarket'
import type { Pool } from 'pg'
import type { Economy } from '../domain/economy'
import { ownedPlots } from '../domain/management'
import { rankingKeys } from '../online/rankingProtocol'
import type { RankedPlayer, RankSample, WorldRanking } from '../online/rankingProtocol'
import { financialSummary, transact } from '../simulation/actions'
import { readEstate, RequestError } from './economy'

interface RankingEstate {
  playerId: string
  displayName: string
  host: boolean
  cash: number
  settledAt: number
  snapshot: Economy | null
  tenderWon?: boolean
}

type RankContext = Pick<WorldRanking, 'worldName' | 'capacity' | 'calculatedAt'>
type RankSource = WorldRanking | (RankContext & { seed: number; ruleset: string; estates: RankingEstate[] })

export function calculateStandings(estates: RankingEstate[], now: number, seed: number, events: readonly EconomicEvent[] = []) {
  const players: RankedPlayer[] = estates.map(({ playerId, displayName, host, tenderWon, ...estate }) => {
    const { state } = transact(withMarketEvents(readEstate({ ...estate, seed }), events), now, undefined, undefined, true, tenderWon)
    const { netWorth, profit } = financialSummary(state, now)
    return {
      playerId, displayName, host, empireName: state.name, netWorth, profit, revenue: state.finance.revenue,
      size: Object.keys(state.buildings).length, plots: ownedPlots(state.management.extraPlots).length,
      ranks: { netWorth: 0, profit: 0, revenue: 0, size: 0 },
    }
  })
  for (const metric of rankingKeys) {
    const ordered = [...players].sort((a, b) => b[metric] - a[metric] || a.playerId.localeCompare(b.playerId))
    for (const [index, player] of ordered.entries()) {
      const previous = ordered[index - 1]
      player.ranks[metric] = previous && previous[metric] === player[metric] ? previous.ranks[metric] : index + 1
    }
  }
  return players.sort((a, b) => a.ranks.netWorth - b.ranks.netWorth || a.playerId.localeCompare(b.playerId))
}

export async function loadRankings(pool: Pool, actor: string, world: string): Promise<WorldRanking> {
  const connection = await pool.connect()
  try {
    await connection.query('begin; set local statement_timeout = 15000')
    const locked = await connection.query<{ source: RankSource; calendar: WorldMarket }>(
      'select competitive_private.lock_rankings($1,$2) as source, competitive_private.read_world_market($1,$2) as calendar', [actor, world],
    )
    const row = locked.rows[0]
    const source = row?.source
    if (!row || !source) throw new Error('Ranking unavailable')
    if ('players' in source) {
      await connection.query('commit')
      return source
    }
    const { estates, calculatedAt, worldName, capacity, seed, ruleset } = source
    if (ruleset !== '3.5') throw new Error('Unknown competitive ruleset')
    const winners = new Map<number, string | null | undefined>()
    for (const estate of estates) {
      const pending = estate.snapshot?.management.procurement?.pending
      if (!pending || pending.offer.closesAt > calculatedAt) continue
      const round = pending.offer.round
      if (!winners.has(round)) winners.set(round, await resolveTender(connection, actor, world, round))
      const winner = winners.get(round)
      if (winner) estate.tenderWon = estate.playerId === winner
    }
    const players = calculateStandings(estates, calculatedAt, seed, publishWorldMarket(row.calendar, calculatedAt).events)
    const stored = await connection.query<{ history: RankSample[] }>(
      'select competitive_private.store_rankings($1,$2,$3,$4) as history',
      [actor, world, calculatedAt, JSON.stringify(players)],
    )
    await connection.query('commit')
    return { calculatedAt, worldName, capacity, players, history: stored.rows[0]?.history ?? [] }
  } catch (error) {
    await connection.query('rollback').catch(() => undefined)
    if (error && typeof error === 'object' && 'code' in error && error.code === '42501') {
      throw new RequestError(403, 'World membership is required.')
    }
    throw error
  } finally {
    connection.release()
  }
}
