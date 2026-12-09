import { createEconomy, cycleMs } from '../domain/economy'
import { loadSave, saveKey, writeSave } from '../persistence/localSave'
import type { LoadedSave, StoragePort } from '../persistence/localSave'
import { transact } from '../simulation/actions'
import type { Action } from '../simulation/actions'

export function createLocalSession(storage: StoragePort, startedAt: number) {
  let knownRaw: string | null | undefined
  let current: LoadedSave | undefined
  let dirty = false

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
    return loadSave({ getItem: () => raw }, now)
  }

  current = read(startedAt)
  const initial = { ...current, now: Math.max(startedAt, current.empire.settledAt) }

  // The caller holds the origin's save lock across the read, settlement and write.
  function run(wallTime: number, action?: Action) {
    const loaded = read(wallTime)
    const now = Math.max(wallTime, loaded.empire.settledAt)
    const result = transact(loaded.empire, now, action)
    const offline = now - loaded.empire.settledAt >= cycleMs * 2 &&
      (result.produced > 0 || result.skipped > 0)
      ? { produced: result.produced, skipped: result.skipped, capped: result.capped }
      : undefined
    current = { ...loaded, empire: result.state }
    dirty ||= result.state !== loaded.empire || loaded.status === 'new' || loaded.migrated === true

    if (dirty && loaded.status !== 'corrupt' && loaded.status !== 'unsupported' && loaded.status !== 'unavailable') {
      const saved = writeSave({
        setItem(key, value) {
          storage.setItem(key, value)
          knownRaw = value
        },
      }, result.state)
      current = { empire: result.state, status: saved ? 'saved' : 'unavailable' }
      dirty = !saved
    }
    return { ...current, now, offline, error: result.error }
  }

  return { initial, run }
}
