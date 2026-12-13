import { createHash } from 'node:crypto'
import type { EconomicEvent } from '../domain/economicEvents'
import { withMarketEvents, withoutMarketEvents } from '../simulation/marketState'
import { publishWorldMarket } from './worldMarket'
import type { WorldMarket } from './worldMarket'
import type { Pool } from 'pg'
import { createEconomy, cycleMs } from '../domain/economy'
import type { Economy } from '../domain/economy'
import { ownedPlots } from '../domain/management'
import type { Entry } from '../domain/management'
import type { CompetitiveResponse } from '../online/economyProtocol'
import { financialSummary, transact } from '../simulation/actions'
import type { Action } from '../simulation/actions'
import type { Command } from './command'

interface LockedEstate {
  cash: number
  netWorth: number
  settledAt: number
  revision: string
  now: number
  seed: number
  ruleset: string
  snapshot: Economy | null
  priorDigest: string | null
  priorResponse: CompetitiveResponse | null
}

export class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

type StoredEstate = Pick<LockedEstate, 'snapshot' | 'cash' | 'settledAt' | 'seed'>

export function readEstate(estate: StoredEstate) {
  const current = estate.snapshot ?? createEconomy(estate.settledAt)
  if (!estate.snapshot) {
    current.cashCents = estate.cash
    current.management.marketSeed = estate.seed
  }
  if (current.management.marketSeed !== estate.seed) throw new Error('Estate market seed mismatch')

  return current
}

export function executeEconomy(estate: StoredEstate & { now: number }, action: Action | null, events: readonly EconomicEvent[] = []) {
  const current = withMarketEvents(readEstate(estate), events)
  const journal: Entry[] = []
  const result = transact(current, estate.now, action ?? undefined, journal, true)
  const progressed = result.produced > 0 || result.skipped > 0
  const offline = progressed && estate.now - current.settledAt >= cycleMs * 2
    ? { produced: result.produced, skipped: result.skipped, capped: result.capped }
    : undefined
  return {
    journal,
    changed: !estate.snapshot || result.state !== current,
    empire: result.state,
    netWorth: financialSummary(result.state, estate.now).netWorth,
    error: result.error,
    offline,
  }
}

export async function runCommand(pool: Pool, actor: string, command: Command): Promise<CompetitiveResponse> {
  const { worldId, action, requestId } = command
  const digest = action ? createHash('sha256').update(JSON.stringify(action)).digest() : null
  const connection = await pool.connect()
  try {
    await connection.query('begin; set local statement_timeout = 15000')
    const locked = await connection.query<{ estate: LockedEstate; calendar: WorldMarket }>(
      'select competitive_private.lock_economy($1,$2,$3) as estate, competitive_private.read_world_market($1,$2) as calendar', [actor, worldId, digest ? requestId : null],
    )
    const row = locked.rows[0]
    const estate = row?.estate
    if (!row || !estate || estate.ruleset !== '3.5') throw new Error('Unknown competitive ruleset')
    if (estate.priorResponse) {
      if (estate.priorDigest !== digest?.toString('hex')) throw new RequestError(409, 'Request key already used for a different action.')
      await connection.query('commit')
      return estate.priorResponse
    }

    const market = publishWorldMarket(row.calendar, estate.now)
    const { journal, changed, ...result } = executeEconomy(estate, action, market.events)
    const empire = withoutMarketEvents(result.empire)
    const write = changed || action !== null || estate.netWorth !== result.netWorth
    const response = { ...result, empire, market, now: estate.now, revision: write ? String(BigInt(estate.revision) + 1n) : estate.revision }
    if (write) {
      await connection.query('select competitive_private.commit_economy($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [
        actor, worldId, estate.revision, empire, result.netWorth,
        ownedPlots(result.empire.management.extraPlots).map(plot => plot.id),
        JSON.stringify(journal), digest ? requestId : null, digest, digest ? response : null,
      ])
    }
    await connection.query('commit')
    return response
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
