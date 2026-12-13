import { reservedUnits } from './procurement'
import { legacyConstruction, tuning } from './tuning'
import { createEmpire } from './empire'
import type { Empire, PlotId } from './empire'
import { createManagement } from './management'
import type { Management } from './management'

export const cycleMs = tuning.cycleMs
export const offlineCapMs = tuning.offlineHours * 60 * 60 * 1000
export const storageCapacity = tuning.warehouse.base
export const maxLevel = tuning.upgrades.throughputPercent.length

export const resources = {
  logs: { name: 'Logs', price: tuning.resources.logs },
  lumber: { name: 'Lumber', price: tuning.resources.lumber },
  ironOre: { name: 'Iron ore', price: tuning.resources.ironOre },
  coal: { name: 'Coal', price: tuning.resources.coal },
  steel: { name: 'Steel', price: tuning.resources.steel },
  grain: { name: 'Grain', price: tuning.resources.grain },
  food: { name: 'Packaged food', price: tuning.resources.food },
  energy: { name: 'Electricity', price: tuning.resources.energy },
}
export type ResourceId = keyof typeof resources
export const resourceIds = Object.keys(resources) as ResourceId[]

export type Inventory = Record<ResourceId, number>
export type Recipe = Partial<Inventory>
export interface Costs {
  wages: number
  electricity: number
  maintenance: number
}

interface BusinessDefinition {
  name: string
  cost: number
  inputs: Recipe
  output: { resource: ResourceId; quantity: number }
  powerHundredths: number
  operating: Omit<Costs, 'electricity'>
  color: number
}

function businessCosts(id: keyof typeof tuning.businesses) {
  const { construction, power, wages, maintenance, inputs, output } = tuning.businesses[id]
  return { cost: construction, powerHundredths: power, operating: { wages, maintenance }, inputs, output }
}

export const businesses = {
  logging: { name: 'Logging camp', ...businessCosts('logging'), color: 0x82925c },
  sawmill: { name: 'Sawmill', ...businessCosts('sawmill'), color: 0xb68661 },
  ironMine: { name: 'Iron mine', ...businessCosts('ironMine'), color: 0x91a5ae },
  coalMine: { name: 'Coal mine', ...businessCosts('coalMine'), color: 0x7b858b },
  steelMill: { name: 'Steel mill', ...businessCosts('steelMill'), color: 0xab766d },
  farm: { name: 'Farm', ...businessCosts('farm'), color: 0xb3a26c },
  foodPlant: { name: 'Food processing plant', ...businessCosts('foodPlant'), color: 0x88a991 },
  powerPlant: { name: 'Power plant', ...businessCosts('powerPlant'), color: 0x808fb3 },
} satisfies Record<string, BusinessDefinition>

export type BusinessId = keyof typeof businesses
export const businessIds = Object.keys(businesses) as BusinessId[]
export const getBusiness = (id: BusinessId): BusinessDefinition => businesses[id]

export interface Building {
  business: BusinessId
  level: number
  paused: boolean
  nextCycleAt: number
  investedCents?: number
}
export type Buildings = Partial<Record<PlotId, Building>>

export const emptyFinance = {
  revenue: 0,
  purchases: 0,
  wages: 0,
  electricity: 0,
  maintenance: 0,
  freight: 0,
  construction: 0,
  salvage: 0,
}
export type Finance = typeof emptyFinance

export interface Economy extends Empire {
  buildings: Buildings
  inventory: Inventory
  finance: Finance
  settledAt: number
  management: Management
}

export const emptyInventory: Inventory = {
  logs: 0, lumber: 0, ironOre: 0, coal: 0, steel: 0, grain: 0, food: 0, energy: 0,
}

export function createEconomy(now: number, empire: Empire = createEmpire()): Economy {
  return {
    ...empire, buildings: {}, inventory: { ...emptyInventory },
    finance: { ...emptyFinance }, settledAt: now, management: createManagement(now),
  }
}

export function storedUnits(inventory: Recipe): number {
  return resourceIds.reduce((sum, id) => sum + (inventory[id] ?? 0), 0)
}

export function totalOperatingCost(costs: Costs): number {
  return costs.wages + costs.electricity + costs.maintenance
}

export function upgradeCost(business: BusinessId, currentLevel: number): number {
  return Math.ceil(getBusiness(business).cost * (tuning.upgrades.nextCostPercent[currentLevel - 1] ?? 0) / 100)
}

export function legacyBuildingInvestment(building: Building) {
  const base = legacyConstruction[building.business]
  let cost: number = base
  for (let level = 1; level < building.level; level++) cost += Math.ceil(base * (level + 2) * 15 / 100)
  return cost
}

export function buildingInvestment(building: Building) {
  return building.investedCents ?? legacyBuildingInvestment(building)
}

export function salvageValue(building: Building): number {
  return Math.floor(buildingInvestment(building) / 2)
}

export function warehouseUsed(state: Economy) {
  return storedUnits(state.inventory) + reservedUnits(state.management.procurement)
}
