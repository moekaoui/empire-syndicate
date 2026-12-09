import { plots } from '../domain/empire'
import type { PlotId } from '../domain/empire'
import {
  cycleMs, getBusiness, offlineCapMs, operatingCosts, resourceIds, storageCapacity,
  storedUnits, totalOperatingCost,
} from '../domain/economy'
import type { Building, Economy } from '../domain/economy'
import { marketQuote } from './market'

export type ProductionStatus =
  | { kind: 'paused' }
  | { kind: 'inputs'; missing: { resource: typeof resourceIds[number]; quantity: number }[] }
  | { kind: 'storage'; spaceNeeded: number }
  | { kind: 'cash'; centsNeeded: number }
  | { kind: 'ready' }

export function productionStatus(state: Economy, building: Building): ProductionStatus {
  if (building.paused) return { kind: 'paused' }
  const { inputs, output } = getBusiness(building.business)
  const missing = resourceIds.flatMap(resource => {
    const quantity = (inputs[resource] ?? 0) * building.level - state.inventory[resource]
    return quantity > 0 ? [{ resource, quantity }] : []
  })
  if (missing.length) return { kind: 'inputs', missing }
  const spaceNeeded = storedUnits(state.inventory) + (output.quantity - storedUnits(inputs)) * building.level - storageCapacity
  if (spaceNeeded > 0) return { kind: 'storage', spaceNeeded }
  const centsNeeded = totalOperatingCost(operatingCosts(building.business, building.level)) - state.cashCents
  if (centsNeeded > 0) return { kind: 'cash', centsNeeded }
  return { kind: 'ready' }
}

export function projectedMargin(building: Building, now: number) {
  const { inputs, output } = getBusiness(building.business)
  const inputCost = resourceIds.reduce((sum, id) => sum + (inputs[id] ?? 0) * marketQuote(id, now).buy, 0)
  return (marketQuote(output.resource, now).sell * output.quantity - inputCost) * building.level -
    totalOperatingCost(operatingCosts(building.business, building.level))
}

export interface Settlement {
  state: Economy
  produced: number
  skipped: number
  capped: boolean
}

export function settle(state: Economy, now: number): Settlement {
  const result: Settlement = { state, produced: 0, skipped: 0, capped: false }
  if (now <= state.settledAt) return result

  const cutoff = now - offlineCapMs
  result.capped = state.settledAt < cutoff
  // Copy lazily so polls between cycles leave the saved state untouched.
  function edit() {
    if (result.state === state) {
      result.state = { ...state, settledAt: now, buildings: { ...state.buildings },
        inventory: { ...state.inventory }, finance: { ...state.finance } }
    }
    return result.state
  }

  if (result.capped) {
    edit()
    for (const { id } of plots) {
      const building = state.buildings[id]
      if (building && !building.paused && building.nextCycleAt <= cutoff) {
        const skipped = Math.floor((cutoff - building.nextCycleAt) / cycleMs) + 1
        edit().buildings[id] = { ...building, nextCycleAt: building.nextCycleAt + skipped * cycleMs }
      }
    }
  }

  for (;;) {
    let next: { id: PlotId; building: Building } | undefined
    // Plot order decides ties when two businesses compete for shared resources.
    for (const { id } of plots) {
      const building = result.state.buildings[id]
      if (building && !building.paused && building.nextCycleAt <= now &&
          (!next || building.nextCycleAt < next.building.nextCycleAt)) {
        next = { id, building }
      }
    }
    if (!next) return result

    const { id, building } = next
    const updated = edit()
    updated.buildings[id] = { ...building, nextCycleAt: building.nextCycleAt + cycleMs }
    const costs = operatingCosts(building.business, building.level)
    const { finance } = updated
    if (productionStatus(updated, building).kind !== 'ready' ||
        !Number.isSafeInteger(finance.wages + costs.wages) ||
        !Number.isSafeInteger(finance.electricity + costs.electricity) ||
        !Number.isSafeInteger(finance.maintenance + costs.maintenance)) {
      result.skipped++
      continue
    }

    const { inputs, output } = getBusiness(building.business)
    for (const resource of resourceIds) updated.inventory[resource] -= (inputs[resource] ?? 0) * building.level
    updated.inventory[output.resource] += output.quantity * building.level
    updated.cashCents -= totalOperatingCost(costs)
    finance.wages += costs.wages
    finance.electricity += costs.electricity
    finance.maintenance += costs.maintenance
    result.produced++
  }
}
