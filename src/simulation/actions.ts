import { isPlotId, normalizeEmpireName, plots } from '../domain/empire'
import type { PlotId } from '../domain/empire'
import {
  businessIds, cycleMs, getBusiness, maxLevel, resourceIds, salvageValue, storageCapacity, storedUnits,
  totalOperatingCost, upgradeCost,
} from '../domain/economy'
import type { BusinessId, Economy, Finance, ResourceId } from '../domain/economy'
import { marketQuote } from './market'
import { settle } from './production'
import type { Settlement } from './production'

export type Action =
  | { kind: 'rename'; name: string }
  | { kind: 'select'; plot: PlotId }
  | { kind: 'construct'; plot: PlotId; business: BusinessId }
  | { kind: 'upgrade'; plot: PlotId }
  | { kind: 'pause'; plot: PlotId; paused: boolean }
  | { kind: 'demolish'; plot: PlotId }
  | { kind: 'buy'; resource: ResourceId; quantity: number; limit?: number }
  | { kind: 'sell'; resource: ResourceId; quantity: number; limit?: number }

interface ActionResult {
  state: Economy
  error?: string
}

function apply(state: Economy, now: number, action: Action): ActionResult {
  const reject = (error: string) => ({ state, error })
  const accept = (changes: Partial<Economy>) => ({ state: { ...state, ...changes, settledAt: now } })

  function record(key: keyof Finance, amount: number, direction: 1 | -1, changes: Partial<Economy>) {
    const cashCents = state.cashCents + direction * amount
    const total = state.finance[key] + amount
    if (cashCents < 0) return reject('Insufficient cash for this transaction.')
    if (!Number.isSafeInteger(cashCents) || !Number.isSafeInteger(total)) {
      return reject('This transaction would exceed the accounting limit.')
    }
    return accept({ ...changes, cashCents, finance: { ...state.finance, [key]: total } })
  }

  if (action.kind === 'rename') {
    const name = normalizeEmpireName(action.name)
    return name === null ? reject('Enter an empire name between 1 and 40 characters.') : accept({ name })
  }

  if (action.kind === 'buy' || action.kind === 'sell') {
    const { quantity, resource, kind } = action
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return reject('Enter a positive whole number of units.')
    if (!resourceIds.includes(resource)) return reject('Unknown resource.')
    const onHand = state.inventory[resource]
    const quote = marketQuote(resource, now)
    if (action.limit !== undefined && (kind === 'buy' ? quote.buy > action.limit : quote.sell < action.limit)) {
      return reject('The market price changed. Review the updated quote and try again.')
    }
    if (kind === 'buy') {
      if (quantity > storageCapacity - storedUnits(state.inventory)) return reject('There is insufficient warehouse space.')
      return record('purchases', quote.buy * quantity, -1, { inventory: { ...state.inventory, [resource]: onHand + quantity } })
    }
    if (quantity > onHand) return reject('You do not have enough units to sell.')
    return record('revenue', quote.sell * quantity, 1, { inventory: { ...state.inventory, [resource]: onHand - quantity } })
  }

  if (!isPlotId(action.plot)) return reject('Unknown plot.')
  const { plot } = action
  if (action.kind === 'select') return state.selectedPlotId === plot ? { state } : accept({ selectedPlotId: plot })

  const building = state.buildings[plot]
  if (action.kind === 'construct') {
    if (building) return reject('This plot already has a business.')
    if (!businessIds.includes(action.business)) return reject('Unknown business.')
    const definition = getBusiness(action.business)
    return record('construction', definition.cost, -1, {
      buildings: { ...state.buildings,
        [plot]: { business: action.business, level: 1, paused: false, nextCycleAt: now + cycleMs } },
      selectedPlotId: plot,
    })
  }

  if (!building) return reject('Build a business on this plot first.')
  if (action.kind === 'upgrade') {
    if (building.level >= maxLevel) return reject('This business is already at its maximum level.')
    return record('construction', upgradeCost(building.business, building.level), -1, {
      buildings: { ...state.buildings, [plot]: { ...building, level: building.level + 1, nextCycleAt: now + cycleMs } },
    })
  }

  if (action.kind === 'pause') {
    if (building.paused === action.paused) return { state }
    return accept({
      buildings: { ...state.buildings, [plot]: { ...building, paused: action.paused, nextCycleAt: now + cycleMs } },
    })
  }

  const buildings = { ...state.buildings }
  delete buildings[plot]
  return record('salvage', salvageValue(building), 1, { buildings })
}

export function transact(state: Economy, now: number, action?: Action): Settlement & ActionResult {
  const settlement = settle(state, now)
  if (!action) return settlement
  return { ...settlement, ...apply(settlement.state, Math.max(now, settlement.state.settledAt), action) }
}

export function financialSummary(state: Economy, now: number) {
  const { finance, inventory } = state
  const operations = totalOperatingCost(finance)
  const expenses = finance.purchases + operations
  const profit = finance.revenue - expenses
  const assets = plots.reduce((sum, { id }) => {
    const building = state.buildings[id]
    return sum + (building ? salvageValue(building) : 0)
  }, 0)
  const goods = resourceIds.reduce((sum, id) => sum + inventory[id] * marketQuote(id, now).sell, 0)
  return { operations, expenses, profit, assets, goods, netWorth: state.cashCents + assets + goods }
}
