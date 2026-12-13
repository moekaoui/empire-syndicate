import type { EconomicEvent } from '../domain/economicEvents'
import { eventRules } from '../domain/economicEvents'
import { getBusiness, resourceIds, resources, totalOperatingCost } from '../domain/economy'
import type { Economy, ResourceId } from '../domain/economy'
import { procurementRules } from '../domain/procurement'
import type { ContractKind, ContractOffer } from '../domain/procurement'
import { activeEconomicEvent, eventModifiers } from './eventCalendar'
import { createSite, ownedPlots } from '../domain/management'
import { inspectSite } from './site'
import { freightQuote } from './freight'

const hour = 3_600_000
const industrial = ['lumber', 'steel', 'food', 'energy', 'ironOre', 'coal'] as const

export function procurementOffers(epoch: number, seed: number, now: number, events?: readonly EconomicEvent[]): ContractOffer[] {
  const round = Math.max(0, Math.floor((now - epoch) / procurementRules.roundMs))
  const roundStart = epoch + round * procurementRules.roundMs
  const roundEnd = roundStart + procurementRules.roundMs
  const event = activeEconomicEvent(events, roundStart)
  const rotation = (Math.imul(seed ^ round, 0x9e3779b1) >>> 0) % industrial.length
  const eventResource = event && industrial.find(resource => eventModifiers(event, resource).resource > 0)
  const industrialResource = eventResource ?? industrial[rotation]!
  function offer(tag: string, name: string, kind: ContractKind, resource: ResourceId, units: number,
    installments: number, minimumRep: number, reward: number) {
    const demand = Math.max(-4, Math.min(4, eventModifiers(event, resource).resource))
    const reference = resources[resource].price
    const percent = kind === 'tender' ? 113 : kind === 'recurring' ? 109 : 111
    return {
      id: `${round}-${tag}`, round, name, kind, resource, units, installments, minimumRep, reward,
      unitCents: Math.floor(reference * (percent + demand) / 100),
      minimumBid: Math.ceil(reference * 99 / 100),
      closesAt: kind === 'tender' ? roundStart + procurementRules.biddingHours * hour : roundEnd,
      deliveryHours: kind === 'recurring' ? 48 : kind === 'tender' ? 60 : 36,
      ...(event && demand && { event: eventRules[event.kind].headline }),
    } satisfies ContractOffer
  }
  const primary = round % 2 ? 'grain' : 'logs'
  return [
    offer('logs', 'Regional timber order', 'supply', 'logs', 36, 1, 0, 2),
    offer('grain', 'Regional grain order', 'supply', 'grain', 40, 1, 0, 2),
    offer('industrial', 'Industrial supply order', 'supply', industrialResource, 96, 1, 6, 3),
    offer('strategic', 'Strategic supply order', 'supply', industrialResource, 144, 1, 20, 4),
    offer('recurring', 'Standing supply agreement', 'recurring', primary, 44, 2, 0, 3),
    offer('tender', 'Regional sealed tender', 'tender', industrialResource, 64, 1, 0, 3),
  ]
}

export function procurementAssessment(estate: Economy, now: number) {
  const estimatedUnitCosts: Partial<Record<ResourceId, number>> = {}
  const productionUnitCosts: Partial<Record<ResourceId, number>> = {}
  const producedStock: Partial<Record<ResourceId, number>> = {}
  for (const resource of resourceIds) {
    estimatedUnitCosts[resource] = freightQuote(estate.management, resource, now, 1).net
    producedStock[resource] = Object.values(estate.management.origin[resource] ?? {}).reduce((sum, units) => sum + units, 0)
  }
  for (const { id } of ownedPlots(estate.management.extraPlots)) {
    const building = estate.buildings[id]
    if (!building) continue
    const product = getBusiness(building.business).output.resource
    const { plan, inputValue } = inspectSite(estate, building, estate.management.sites[id] ?? createSite(), now)
    const unit = Math.ceil((totalOperatingCost(plan.costs) + inputValue) / plan.output)
    productionUnitCosts[product] = Math.min(unit, productionUnitCosts[product] ?? Infinity)
  }
  return { estimatedUnitCosts, productionUnitCosts, producedStock }
}
