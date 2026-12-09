import { createEmpire, isPlotId, normalizeEmpireName } from '../domain/empire'
import type { Empire } from '../domain/empire'

export const saveKey = 'empire-syndicate.save'
export const saveVersion = 1

type StoragePort = Pick<Storage, 'getItem' | 'setItem'>
export type SaveStatus = 'new' | 'saved' | 'corrupt' | 'unsupported' | 'unavailable'
export interface LoadedSave {
  empire: Empire
  status: SaveStatus
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const fallback = (status: SaveStatus): LoadedSave => ({ empire: createEmpire(), status })

export function loadSave(storage: Pick<StoragePort, 'getItem'>): LoadedSave {
  let raw
  try {
    raw = storage.getItem(saveKey)
  } catch {
    return fallback('unavailable')
  }
  if (raw === null) return fallback('new')

  let envelope: unknown
  try {
    envelope = JSON.parse(raw)
  } catch {
    return fallback('corrupt')
  }
  if (!isRecord(envelope) || typeof envelope.version !== 'number' ||
      !Number.isSafeInteger(envelope.version) || envelope.version < 1) {
    return fallback('corrupt')
  }
  if (envelope.version !== saveVersion) return fallback('unsupported')

  const data = envelope.empire
  if (!isRecord(data) || typeof data.name !== 'string' ||
      typeof data.cashCents !== 'number' || !Number.isSafeInteger(data.cashCents) ||
      data.cashCents < 0 || !isPlotId(data.selectedPlotId)) {
    return fallback('corrupt')
  }
  const name = normalizeEmpireName(data.name)
  if (name === null) return fallback('corrupt')

  return { empire: { name, cashCents: data.cashCents, selectedPlotId: data.selectedPlotId }, status: 'saved' }
}

export function writeSave(storage: StoragePort, empire: Empire): boolean {
  // Recheck the format before writing in case a newer app opened in another tab.
  const status = loadSave(storage).status
  if (status !== 'new' && status !== 'saved') return false
  try {
    storage.setItem(saveKey, JSON.stringify({ version: saveVersion, empire }))
    return true
  } catch {
    return false
  }
}
