import { getBusiness, resourceIds, storedUnits, totalOperatingCost } from '../domain/economy'
import type { Building, Economy, Inventory } from '../domain/economy'
import { plots } from '../domain/empire'
import type { PlotId } from '../domain/empire'
import { capacity, createSite } from '../domain/management'
import type { Site } from '../domain/management'
import { addOutput, entry, takeInventory } from './ledger'
import { marketQuote } from './market'

export function repairCost(building: Building, site: Site) {
  return Math.ceil(getBusiness(building.business).cost * building.level * (1000 - site.condition) / 12_000)
}

export function productionPlan(state: Economy, building: Building, site: Site, now: number) {
  const definition = getBusiness(building.business)
  const conditionFactor = Math.min(1000, 500 + site.condition)
  const efficiency = Math.floor(site.staffing * site.wageRate * conditionFactor / 100_000)
  const output = Math.max(1, Math.floor(definition.output.quantity * building.level * efficiency / 100))
  const inputs = Object.fromEntries(resourceIds.map(id => {
    const base = definition.inputs[id] ?? 0
    return [id, base && Math.ceil(base * building.level * site.staffing / 100)]
  })) as Inventory
  const power = Math.ceil(definition.powerHundredths * building.level * site.staffing / 10_000)
  const localPower = Math.min(power, Math.max(0, state.inventory.energy - inputs.energy))
  const grid = power - localPower
  const laborRate = site.staffing === 125 ? 160 : site.staffing
  const costs = {
    wages: Math.ceil(definition.operating.wages * building.level * laborRate * site.wageRate / 10_000),
    electricity: grid * marketQuote('energy', now).buy,
    maintenance: definition.operating.maintenance * building.level,
  }
  const wear = site.staffing > 100 ? 4 : site.staffing >= 100 ? 2 : 1
  return { definition, efficiency, output, inputs, power, localPower, grid, costs, wear }
}

export function inspectSite(state: Economy, building: Building, site: Site, now: number) {
  const service = site.autoRepair && site.condition <= 550 ? repairCost(building, site) : 0
  const effectiveSite = service ? { ...site, condition: 1000 } : site
  const plan = productionPlan(state, building, effectiveSite, now)
  const missing = resourceIds.flatMap(resource => {
    const quantity = plan.inputs[resource] - state.inventory[resource]
    return quantity > 0 ? [{ resource, quantity }] : []
  })
  const spaceNeeded = storedUnits(state.inventory) + plan.output - storedUnits(plan.inputs) - plan.localPower -
    capacity(state.management.extraPlots)
  const centsNeeded = totalOperatingCost(plan.costs) + service - state.cashCents
  const status = building.paused ? { kind: 'paused' } as const
    : effectiveSite.condition < 200 ? { kind: 'condition' } as const
    : missing.length ? { kind: 'inputs', missing } as const
    : !state.management.allowGrid && plan.grid ? { kind: 'power', quantity: plan.grid } as const
    : spaceNeeded > 0 ? { kind: 'storage', spaceNeeded } as const
    : centsNeeded > 0 ? { kind: 'cash', centsNeeded } as const
    : { kind: 'ready' } as const
  const inputValue = resourceIds.reduce((sum, id) => sum + plan.inputs[id] * marketQuote(id, now).buy, 0) +
    plan.localPower * marketQuote('energy', now).sell
  const outputValue = plan.output * marketQuote(plan.definition.output.resource, now).sell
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
