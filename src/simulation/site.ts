import { getBusiness, resourceIds, storedUnits, totalOperatingCost, warehouseUsed } from '../domain/economy'
import type { Building, Economy, Inventory } from '../domain/economy'
import { plots } from '../domain/empire'
import type { PlotId } from '../domain/empire'
import { capacity, createSite } from '../domain/management'
import type { Site } from '../domain/management'
import { addOutput, entry, takeInventory } from './ledger'
import { marketQuote } from './market'
import { freightQuote, standardFreight } from './freight'
import { tuning } from '../domain/tuning'

export function repairCost(building: Building, site: Site) {
  return Math.ceil(getBusiness(building.business).cost * (tuning.upgrades.throughputPercent[building.level - 1] ?? 100) * (1000 - site.condition) / (100 * tuning.maintenance.repairDivisor))
}

export function productionPlan(state: Economy, building: Building, site: Site, now: number) {
  const definition = getBusiness(building.business)
  const throughput = tuning.upgrades.throughputPercent[building.level - 1] ?? 100
  const conditionFactor = Math.min(1000, 1000 - tuning.maintenance.impairedCondition + site.condition)
  const efficiency = Math.floor(site.staffing * site.wageRate * conditionFactor / 100_000)
  const output = Math.max(1, Math.floor(definition.output.quantity * throughput * efficiency / 10_000))
  const inputs = Object.fromEntries(resourceIds.map(id => {
    const base = definition.inputs[id] ?? 0
    return [id, base && Math.ceil(base * throughput * site.staffing / 10_000)]
  })) as Inventory
  const power = Math.ceil(definition.powerHundredths * throughput * site.staffing / 1_000_000)
  const localPower = Math.min(power, Math.max(0, state.inventory.energy - inputs.energy))
  const grid = power - localPower
  const laborRate = site.staffing === tuning.labor.overtimeCrew ? tuning.labor.overtimeWages : site.staffing
  const costs = {
    wages: Math.ceil(definition.operating.wages * throughput * laborRate * site.wageRate / 1_000_000),
    electricity: grid * marketQuote('energy', now, state.management.marketSeed, state.management.marketEvents).buy,
    maintenance: Math.ceil(definition.operating.maintenance * (throughput + (building.level - 1) * tuning.upgrades.maintenancePerLevel) / 100),
  }
  const wear = site.staffing > 100 ? tuning.labor.overtimeWear : site.staffing === 100 ? tuning.labor.standardWear : tuning.labor.reducedWear
  return { definition, efficiency, output, inputs, power, localPower, grid, costs, wear }
}

export function inspectSite(state: Economy, building: Building, site: Site, now: number) {
  const service = site.autoRepair && site.condition <= tuning.maintenance.autoRepairCondition ? repairCost(building, site) : 0
  const effectiveSite = service ? { ...site, condition: 1000 } : site
  const plan = productionPlan(state, building, effectiveSite, now)
  const missing = resourceIds.flatMap(resource => {
    const quantity = plan.inputs[resource] - state.inventory[resource]
    return quantity > 0 ? [{ resource, quantity }] : []
  })
  const spaceNeeded = warehouseUsed(state) + plan.output - storedUnits(plan.inputs) - plan.localPower -
    capacity(state.management.extraPlots, state.management.hubLevel)
  const product = plan.definition.output.resource
  const rule = state.management.rules[product]
  const shippingHold = rule?.sellEnabled && state.inventory[product] >= rule.sellAbove &&
    standardFreight(state.management, product, now).automatic === 0
  const centsNeeded = totalOperatingCost(plan.costs) + service - state.cashCents
  const status = building.paused ? { kind: 'paused' } as const
    : effectiveSite.condition < tuning.maintenance.minimumCondition ? { kind: 'condition' } as const
    : missing.length ? { kind: 'inputs', missing } as const
    : !state.management.allowGrid && plan.grid ? { kind: 'power', quantity: plan.grid } as const
    : shippingHold ? { kind: 'freight' } as const
    : spaceNeeded > 0 ? { kind: 'storage', spaceNeeded } as const
    : centsNeeded > 0 ? { kind: 'cash', centsNeeded } as const
    : { kind: 'ready' } as const
  const inputValue = resourceIds.reduce((sum, id) => sum + plan.inputs[id] * marketQuote(id, now, state.management.marketSeed, state.management.marketEvents).buy, 0) +
    plan.localPower * marketQuote('energy', now, state.management.marketSeed, state.management.marketEvents).sell
  const outputValue = freightQuote(state.management, product, now, plan.output).net
  return { plan, status, service, inputValue, outputValue, margin: outputValue - inputValue - totalOperatingCost(plan.costs) }
}

export function repairSite(state: Economy, plot: PlotId, now: number) {
  const building = state.buildings[plot]
  if (!building) return 'Build a business on this plot first.'
  const site = state.management.sites[plot] ??= createSite()
  const cost = repairCost(building, site)
  if (!cost) return 'Equipment is already at full condition.'
  if (state.cashCents < cost) return 'Insufficient cash for equipment repair.'
  if (!Number.isSafeInteger(state.finance.maintenance + cost)) return 'This repair would exceed the accounting limit.'
  state.cashCents -= cost
  state.finance.maintenance += cost
  site.stats.maintenance += cost
  site.condition = 1000
  entry(state.management, now, 'repair', -cost, `Equipment repair · ${plots.find(item => item.id === plot)?.name}`)
}

export function operateSite(state: Economy, plot: PlotId, building: Building, now: number) {
  const site = state.management.sites[plot] ??= createSite()
  site.stats.attempted++
  const { plan, status, service, inputValue, outputValue } = inspectSite(state, building, site, now)
  const { costs } = plan
  if (status.kind !== 'ready' ||
      !Number.isSafeInteger(state.finance.wages + costs.wages) ||
      !Number.isSafeInteger(state.finance.electricity + costs.electricity) ||
      !Number.isSafeInteger(state.finance.maintenance + costs.maintenance + service)) return false
  if (service) repairSite(state, plot, now)
  for (const resource of resourceIds) takeInventory(state, resource, plan.inputs[resource])
  if (plan.localPower) takeInventory(state, 'energy', plan.localPower)
  addOutput(state, plot, plan.definition.output.resource, plan.output)
  const cost = totalOperatingCost(costs)
  state.cashCents -= cost
  state.finance.wages += costs.wages
  state.finance.electricity += costs.electricity
  state.finance.maintenance += costs.maintenance
  site.condition -= plan.wear
  site.stats.completed++
  site.stats.produced += plan.output
  site.stats.wages += costs.wages
  site.stats.electricity += costs.electricity
  site.stats.maintenance += costs.maintenance
  site.stats.inputValue += inputValue
  site.stats.outputValue += outputValue
  entry(state.management, now, 'operations', -cost, `Operating costs · ${plots.find(item => item.id === plot)?.name}`)
  return true
}
