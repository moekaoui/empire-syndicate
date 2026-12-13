import { reservedUnits } from '../domain/procurement'
import { resourceIds, resources } from '../domain/economy'
import type { Economy, ResourceId } from '../domain/economy'
import { dayMs, hub } from '../domain/management'
import type { Management } from '../domain/management'
import { tuning } from '../domain/tuning'
import { activeEconomicEvent, eventModifiers } from './eventCalendar'
import { marketQuote } from './market'

export function standardFreight(management: Management, resource: ResourceId, now: number) {
  const basePrice = resources[resource].price
  const tier = hub(management.hubLevel)
  const routeUnits = Math.floor(tier.routeValue / basePrice)
  const today = management.freightDay === Math.floor(now / dayMs)
  const usage = today ? management.shipments[resource] : undefined
  const remainingNetwork = Math.floor((tier.networkValue - (today ? management.freightUsed : 0)) / basePrice)
  const remaining = Math.max(0, Math.min(routeUnits - (usage?.total ?? 0), remainingNetwork))
  const autoNetwork = Math.floor((Math.floor(tier.networkValue * tuning.freight.automaticShare / 100) -
    (today ? management.automaticFreightUsed : 0)) / basePrice)
  const automatic = Math.max(0, Math.min(remaining, autoNetwork,
    Math.floor(routeUnits * tuning.freight.automaticShare / 100) - (usage?.automatic ?? 0)))
  return { remaining, automatic }
}

export function freightQuote(management: Management, resource: ResourceId, now: number, quantity: number) {
  const unitPrice = marketQuote(resource, now, management.marketSeed, management.marketEvents).sell
  const { remaining } = standardFreight(management, resource, now)
  const standard = Math.min(remaining, quantity)
  const overflow = quantity - standard
  // Per-unit rounding keeps the payout independent of how players split orders.
  const surcharge = eventModifiers(activeEconomicEvent(management.marketEvents, now), resource).freight
  const standardFee = Math.ceil(unitPrice * tuning.freight.standardBps * (100 + surcharge) / 1_000_000)
  const overflowFee = Math.ceil(unitPrice * tuning.freight.overflowBps * (100 + surcharge) / 1_000_000)
  const gross = unitPrice * quantity
  const fee = standardFee * standard + overflowFee * overflow
  return { gross, fee, net: gross - fee, overflow }
}

export function recordFreight(management: Management, resource: ResourceId, now: number, quantity: number, automatic: boolean) {
  const day = Math.floor(now / dayMs)
  const standard = Math.min(quantity, standardFreight(management, resource, now).remaining)
  if (management.freightDay !== day) {
    management.freightDay = day
    management.shipments = {}
    management.freightUsed = 0
    management.automaticFreightUsed = 0
  }
  const usage = management.shipments[resource] ??= { total: 0, automatic: 0 }
  usage.total += standard
  const value = standard * resources[resource].price
  management.freightUsed += value
  if (automatic) {
    usage.automatic += standard
    management.automaticFreightUsed += value
  }
}


// Estimate a liquidation in plot-independent catalog order using one shared network budget.
export function inventoryLiquidation(state: Economy, now: number, includeEscrow = false) {
  const procurement = state.management.procurement
  const pledged = includeEscrow ? procurement?.active?.offer.resource : undefined
  const management = { ...state.management, shipments: {} }
  let total = 0
  for (const resource of resourceIds) {
    const quantity = state.inventory[resource] + (resource === pledged ? reservedUnits(procurement) : 0)
    if (!quantity) continue
    const shipment = state.management.shipments[resource]
    if (shipment && state.management.freightDay === Math.floor(now / dayMs)) {
      management.shipments = { ...management.shipments, [resource]: { ...shipment } }
    }
    total += freightQuote(management, resource, now, quantity).net
    recordFreight(management, resource, now, quantity, false)
  }
  return total
}
