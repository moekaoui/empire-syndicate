import { resources } from '../domain/economy'
import type { Economy, ResourceId } from '../domain/economy'
import { completedOpeningOrders } from '../domain/management'
import { tuning } from '../domain/tuning'
import { entry } from './ledger'

export function recordOpeningOrder(state: Economy, resource: ResourceId, now: number, units: number) {
  if (units === 0) return
  const { openingOrders } = state.management
  const terms = tuning.openingOrders
  const current = openingOrders[resource] ?? 0
  if (current >= terms.units || completedOpeningOrders(openingOrders) >= terms.slots) return

  const next = Math.min(terms.units, current + units)
  if (next === terms.units && !Number.isSafeInteger(state.cashCents + terms.award)) return
  openingOrders[resource] = next
  if (next < terms.units) return
  state.cashCents += terms.award
  entry(state.management, now, 'opening-order', terms.award, `Opening order · ${resources[resource].name}`)
}
