import { marketEventsConfig } from '../domain/economicEvents'
import type { LocalMarket, MarketPublication } from '../domain/economicEvents'
import type { VisitReport } from '../domain/briefing'
import { localEventDraw, marketPublication } from '../simulation/eventCalendar'
import { marketEpochMs } from '../simulation/market'
import { withMarketEvents, withoutMarketEvents } from '../simulation/marketState'
import { localVisit } from './localBriefing'
import { createEconomy, cycleMs } from '../domain/economy'
import { loadSave, saveKey, writeSave } from '../persistence/localSave'
import type { LoadedSave, StoragePort } from '../persistence/localSave'
import { transact } from '../simulation/actions'
import type { Action } from '../simulation/actions'

export function createLocalSession(storage: StoragePort, startedAt: number, newMarket?: LocalMarket) {
  let knownRaw: string | null | undefined
  let current: LoadedSave | undefined
  let dirty = false
  let report: VisitReport | undefined
  let edition: { key: string; market: MarketPublication } | undefined

  function read(now: number): LoadedSave {
    let raw: string | null
    try {
      raw = storage.getItem(saveKey)
    } catch {
      return { empire: current?.empire ?? createEconomy(now), status: 'unavailable' }
    }
    if (current && raw === knownRaw) {
      if (current.status === 'unavailable') {
        const status = raw === null ? 'new' : loadSave({ getItem: () => raw }, now).status
        return { ...current, status }
      }
      return current
    }
    knownRaw = raw
    dirty = false
    const loaded = loadSave({ getItem: () => raw }, now)
    if (raw === null && loaded.status === 'new' && newMarket) loaded.empire.management.localMarket = newMarket
    return loaded
  }

  current = read(startedAt)
  const initial = { ...current, now: Math.max(startedAt, current.empire.settledAt),
    market: undefined as MarketPublication | undefined, report: undefined as VisitReport | undefined }

  // The caller holds the origin's save lock across the read, settlement and write.
  function run(wallTime: number, action?: Action, requestVisit = false, enableMarket = false) {
    const loaded = read(wallTime)
    const now = Math.max(wallTime, loaded.empire.settledAt)
    if (enableMarket && newMarket && !loaded.empire.management.localMarket && (loaded.status === 'saved' || loaded.status === 'new')) {
      loaded.empire.management.localMarket = { seed: newMarket.seed, startsAt: now + marketEventsConfig.openingGraceMs }
      dirty = true
    }
    const profile = loaded.empire.management.localMarket
    const editionKey = profile ? `${profile.seed}:${profile.startsAt}:${Math.floor(now / marketEpochMs)}` : undefined
    if (profile && editionKey && edition?.key !== editionKey) {
      edition = { key: editionKey, market: marketPublication(profile.startsAt, now, localEventDraw(profile.seed)) }
    }
    const market = profile ? edition?.market : undefined
    const projected = market ? withMarketEvents(loaded.empire, market.events) : loaded.empire
    const result = transact(projected, now, action)
    const empire = withoutMarketEvents(result.state)
    const offline = now - loaded.empire.settledAt >= cycleMs * 2 &&
      (result.produced > 0 || result.skipped > 0)
      ? { produced: result.produced, skipped: result.skipped, capped: result.capped }
      : undefined
    current = { ...loaded, empire }
    dirty ||= result.state !== projected || loaded.status === 'new' || loaded.migrated === true

    if (dirty && loaded.status !== 'corrupt' && loaded.status !== 'unsupported' && loaded.status !== 'unavailable') {
      const saved = writeSave({
        setItem(key, value) {
          storage.setItem(key, value)
          knownRaw = value
        },
      }, empire)
      current = { empire, status: saved ? 'saved' : 'unavailable' }
      dirty = !saved
    }
    if (requestVisit) report = localVisit(storage, empire, now)
    return { ...current, now, market, report, offline, error: result.error }
  }

  return { initial, run }
}
