import { getBusiness, resourceIds, resources } from '../domain/economy'
import type { Economy, ResourceId } from '../domain/economy'
import { createSite, ownedPlots } from '../domain/management'
import { tuning } from '../domain/tuning'
import { inspectSite } from './site'
import { activeEconomicEvent, eventModifiers } from './eventCalendar'

export function briefingDetails(estate: Economy, now: number) {
  const sites = ownedPlots(estate.management.extraPlots).flatMap(plot => {
    const building = estate.buildings[plot.id]
    if (!building) return []
    const site = estate.management.sites[plot.id] ?? createSite()
    const { status } = inspectSite(estate, building, site, now)
    return [{ plot, building, site, status }]
  })
  const conditions = sites.filter(({ site }) => site.condition <= tuning.maintenance.autoRepairCondition)
    .map(({ plot, site }) => ({ plot: plot.name, condition: Math.floor(site.condition / 10), autoRepair: site.autoRepair }))
  const shortages = sites.flatMap(({ plot, status }) => {
    if (status.kind === 'inputs') return [{ plot: plot.name, shortage: status.missing.map(item =>
      `${item.quantity} ${resources[item.resource].name.toLowerCase()}`).join(', ') }]
    if (status.kind === 'power') return [{ plot: plot.name, shortage: `${status.quantity} electricity` }]
    if (status.kind === 'storage') return [{ plot: plot.name, shortage: `${status.spaceNeeded} warehouse spaces` }]
    return []
  })
  const warnings = sites.flatMap<{ plot: string; text: string; cents?: number }>(({ plot, status }) => {
    if (status.kind === 'cash') return [{ plot: plot.name, text: 'Operating funds are short.', cents: status.centsNeeded }]
    if (status.kind === 'freight') return [{ plot: plot.name, text: 'Automatic freight is exhausted and reserve stock is full.' }]
    if (status.kind === 'paused') return [{ plot: plot.name, text: 'Production is paused.' }]
    return []
  })
  const loan = estate.management.loan
  const nextPayment = loan ? {
    at: loan.nextDueAt, overdue: loan.duePrincipal + loan.interestDue,
    cents: Math.min(loan.principal, loan.duePrincipal + loan.installment) + loan.interestDue +
      Math.ceil(loan.principal * loan.rateBps / 10_000),
  } : undefined
  const active = activeEconomicEvent(estate.management.marketEvents, now)
  const opportunities = resourceIds.flatMap<{ resource: ResourceId; change: number; kind: 'sale' | 'purchase'; quantity: number }>(resource => {
    const change = eventModifiers(active, resource, now).resource
    if (change > 0 && estate.inventory[resource] > 0) {
      return [{ resource, change, kind: 'sale' as const, quantity: estate.inventory[resource] }]
    }
    if (change < 0 && sites.some(({ building }) => !building.paused && (getBusiness(building.business).inputs[resource] ||
      (resource === 'energy' && estate.management.allowGrid && getBusiness(building.business).powerHundredths > 0)))) {
      return [{ resource, change, kind: 'purchase' as const, quantity: estate.inventory[resource] }]
    }
    return []
  })
  return { conditions, shortages, warnings, nextPayment, opportunities, freightSurcharge: eventModifiers(active, 'logs').freight }
}
