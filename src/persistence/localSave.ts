import { isPlotId, normalizeEmpireName, plots } from '../domain/empire'
import type { Empire } from '../domain/empire'
import {
  businessIds, createEconomy, cycleMs, emptyFinance, maxLevel, resourceIds, storedUnits,
} from '../domain/economy'
import type { Building, Economy, Finance, Inventory } from '../domain/economy'
import { capacity, createManagement, ownedPlots } from '../domain/management'
import { readManagement } from './readManagement'
import { isInteger, isRecord, readCounters } from './validation'

export const saveKey = 'empire-syndicate.save'
export const saveVersion = 3

export type StoragePort = Pick<Storage, 'getItem' | 'setItem'>
export type SaveStatus = 'new' | 'saved' | 'corrupt' | 'unsupported' | 'unavailable'
export interface LoadedSave {
  empire: Economy
  status: SaveStatus
  migrated?: true
}

function readEmpire(data: Record<string, unknown>): Empire | undefined {
  if (typeof data.name !== 'string' || !isInteger(data.cashCents) || !isPlotId(data.selectedPlotId)) return
  const name = normalizeEmpireName(data.name)
  if (name === null) return
  return { name, cashCents: data.cashCents, selectedPlotId: data.selectedPlotId }
}

function readBuilding(value: unknown, settledAt: number): Building | undefined {
  if (!isRecord(value) || typeof value.paused !== 'boolean' || !isInteger(value.level) ||
      value.level < 1 || value.level > maxLevel || !isInteger(value.nextCycleAt) ||
      value.nextCycleAt > settledAt + cycleMs || (!value.paused && value.nextCycleAt <= settledAt)) return
  const business = businessIds.find(id => id === value.business)
  if (!business) return
  return { business, level: value.level, paused: value.paused, nextCycleAt: value.nextCycleAt }
}

function readEconomy(data: Record<string, unknown>, empire: Empire, version: number): Economy | undefined {
  const { settledAt } = data
  if (!isInteger(settledAt) || settledAt > 8.64e15 || !isRecord(data.buildings)) return
  const inventory: Inventory | undefined = readCounters(data.inventory, resourceIds)
  const finance: Finance | undefined = readCounters(data.finance, Object.keys(emptyFinance) as (keyof Finance)[])
  if (!inventory || !finance) return

  const buildings: Economy['buildings'] = {}
  for (const { id } of plots) {
    if (!Object.hasOwn(data.buildings, id)) continue
    const building = readBuilding(data.buildings[id], settledAt)
    if (!building) return
    buildings[id] = building
  }
  if (Object.keys(data.buildings).length !== Object.keys(buildings).length) return
  const management = version === 2 ? createManagement(settledAt) : readManagement(data.management, buildings, inventory, settledAt)
  if (!management || storedUnits(inventory) > capacity(management.extraPlots)) return
  const owns = ownedPlots(management.extraPlots)
  if (!owns.some(plot => plot.id === empire.selectedPlotId) ||
      Object.keys(buildings).some(id => !owns.some(plot => plot.id === id))) return
  return { ...empire, settledAt, inventory, finance, buildings, management }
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
  const empire = readEconomy(envelope.empire, base, envelope.version)
  if (!empire) return fallback('corrupt')
  return envelope.version === 2 ? { empire, status: 'saved', migrated: true } : { empire, status: 'saved' }
}

export function writeSave(storage: Pick<StoragePort, 'setItem'>, empire: Economy): boolean {
  try {
    storage.setItem(saveKey, JSON.stringify({ version: saveVersion, empire }))
    return true
  } catch {
    return false
  }
}
