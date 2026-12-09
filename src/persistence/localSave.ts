import { isPlotId, normalizeEmpireName, plots } from '../domain/empire'
import type { Empire } from '../domain/empire'
import {
  businessIds, createEconomy, cycleMs, emptyFinance, maxLevel, resourceIds, storageCapacity, storedUnits,
} from '../domain/economy'
import type { Building, Economy, Finance, Inventory } from '../domain/economy'

export const saveKey = 'empire-syndicate.save'
export const saveVersion = 2

export type StoragePort = Pick<Storage, 'getItem' | 'setItem'>
export type SaveStatus = 'new' | 'saved' | 'corrupt' | 'unsupported' | 'unavailable'
export interface LoadedSave {
  empire: Economy
  status: SaveStatus
  migrated?: true
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function readEmpire(data: Record<string, unknown>): Empire | undefined {
  if (typeof data.name !== 'string' || !isInteger(data.cashCents) || !isPlotId(data.selectedPlotId)) return
  const name = normalizeEmpireName(data.name)
  if (name === null) return
  return { name, cashCents: data.cashCents, selectedPlotId: data.selectedPlotId }
}

function readCounters<K extends string>(value: unknown, keys: K[]): Record<K, number> | undefined {
  if (!isRecord(value)) return
  const counters = {} as Record<K, number>
  for (const key of keys) {
    const amount = value[key]
    if (!isInteger(amount)) return
    counters[key] = amount
  }
  return counters
}

function readBuilding(value: unknown, settledAt: number): Building | undefined {
  if (!isRecord(value) || typeof value.paused !== 'boolean' || !isInteger(value.level) ||
      value.level < 1 || value.level > maxLevel || !isInteger(value.nextCycleAt) ||
      value.nextCycleAt > settledAt + cycleMs || (!value.paused && value.nextCycleAt <= settledAt)) return
  const business = businessIds.find(id => id === value.business)
  if (!business) return
  return { business, level: value.level, paused: value.paused, nextCycleAt: value.nextCycleAt }
}

function readEconomy(data: Record<string, unknown>, empire: Empire): Economy | undefined {
  const { settledAt } = data
  if (!isInteger(settledAt) || settledAt > 8.64e15 || !isRecord(data.buildings)) return
  const inventory: Inventory | undefined = readCounters(data.inventory, resourceIds)
  const finance: Finance | undefined = readCounters(data.finance, Object.keys(emptyFinance) as (keyof Finance)[])
  if (!inventory || !finance || storedUnits(inventory) > storageCapacity) return

  const buildings: Economy['buildings'] = {}
  for (const { id } of plots) {
    if (!Object.hasOwn(data.buildings, id)) continue
    const building = readBuilding(data.buildings[id], settledAt)
    if (!building) return
    buildings[id] = building
  }
  if (Object.keys(data.buildings).length !== Object.keys(buildings).length) return
  return { ...empire, settledAt, inventory, finance, buildings }
}

export function loadSave(storage: Pick<StoragePort, 'getItem'>, now: number): LoadedSave {
  const fallback = (status: SaveStatus): LoadedSave => ({ empire: createEconomy(now), status })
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
  if (!isRecord(envelope) || !isInteger(envelope.version) || envelope.version < 1) return fallback('corrupt')
  if (envelope.version > saveVersion) return fallback('unsupported')
  if (!isRecord(envelope.empire)) return fallback('corrupt')
  const base = readEmpire(envelope.empire)
  if (!base) return fallback('corrupt')

  if (envelope.version === 1) return { empire: createEconomy(now, base), status: 'saved', migrated: true }
  const empire = readEconomy(envelope.empire, base)
  return empire ? { empire, status: 'saved' } : fallback('corrupt')
}

export function writeSave(storage: Pick<StoragePort, 'setItem'>, empire: Economy): boolean {
  try {
    storage.setItem(saveKey, JSON.stringify({ version: saveVersion, empire }))
    return true
  } catch {
    return false
  }
}
