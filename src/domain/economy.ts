import { createEmpire } from './empire'
import type { Empire, PlotId } from './empire'

export const cycleMs = 30_000
export const offlineCapMs = 24 * 60 * 60 * 1000
export const storageCapacity = 500
export const maxLevel = 10

export const resources = {
  logs: { name: 'Logs', price: 1600 },
  lumber: { name: 'Lumber', price: 3800 },
  ironOre: { name: 'Iron ore', price: 2600 },
  coal: { name: 'Coal', price: 1800 },
  steel: { name: 'Steel', price: 7200 },
  grain: { name: 'Grain', price: 1200 },
  food: { name: 'Packaged food', price: 3400 },
  energy: { name: 'Electricity', price: 3000 },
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
  operating: Costs
  color: number
}

export const businesses = {
  logging: { name: 'Logging camp', cost: 300_000, inputs: {},
    output: { resource: 'logs', quantity: 6 }, operating: { wages: 2300, electricity: 700, maintenance: 800 }, color: 0x82925c },
  sawmill: { name: 'Sawmill', cost: 480_000, inputs: { logs: 6 },
    output: { resource: 'lumber', quantity: 6 }, operating: { wages: 3000, electricity: 1500, maintenance: 1000 }, color: 0xb68661 },
  ironMine: { name: 'Iron mine', cost: 420_000, inputs: {},
    output: { resource: 'ironOre', quantity: 5 }, operating: { wages: 3000, electricity: 1800, maintenance: 1300 }, color: 0x91a5ae },
  coalMine: { name: 'Coal mine', cost: 360_000, inputs: {},
    output: { resource: 'coal', quantity: 6 }, operating: { wages: 2600, electricity: 1300, maintenance: 1000 }, color: 0x7b858b },
  steelMill: { name: 'Steel mill', cost: 690_000, inputs: { ironOre: 5, coal: 4 },
    output: { resource: 'steel', quantity: 5 }, operating: { wages: 3300, electricity: 1800, maintenance: 1100 }, color: 0xab766d },
  farm: { name: 'Farm', cost: 320_000, inputs: {},
    output: { resource: 'grain', quantity: 8 }, operating: { wages: 2200, electricity: 600, maintenance: 900 }, color: 0xb3a26c },
  foodPlant: { name: 'Food processing plant', cost: 490_000, inputs: { grain: 8 },
    output: { resource: 'food', quantity: 7 }, operating: { wages: 3000, electricity: 1500, maintenance: 1200 }, color: 0x88a991 },
  powerPlant: { name: 'Power plant', cost: 410_000, inputs: { coal: 5 },
    output: { resource: 'energy', quantity: 7 }, operating: { wages: 2400, electricity: 900, maintenance: 1300 }, color: 0x808fb3 },
} satisfies Record<string, BusinessDefinition>

export type BusinessId = keyof typeof businesses
export const businessIds = Object.keys(businesses) as BusinessId[]
export const getBusiness = (id: BusinessId): BusinessDefinition => businesses[id]

export interface Building {
  business: BusinessId
  level: number
  paused: boolean
  nextCycleAt: number
}
export type Buildings = Partial<Record<PlotId, Building>>

export const emptyFinance = {
  revenue: 0,
  purchases: 0,
  wages: 0,
  electricity: 0,
  maintenance: 0,
  construction: 0,
  salvage: 0,
}
export type Finance = typeof emptyFinance

export interface Economy extends Empire {
  buildings: Buildings
  inventory: Inventory
  finance: Finance
  settledAt: number
}

export const emptyInventory: Inventory = {
  logs: 0, lumber: 0, ironOre: 0, coal: 0, steel: 0, grain: 0, food: 0, energy: 0,
}

export function createEconomy(now: number, empire: Empire = createEmpire()): Economy {
  return {
    ...empire, buildings: {}, inventory: { ...emptyInventory },
    finance: { ...emptyFinance }, settledAt: now,
  }
}

export function storedUnits(inventory: Recipe): number {
  return resourceIds.reduce((sum, id) => sum + (inventory[id] ?? 0), 0)
}

export function operatingCosts(business: BusinessId, level: number): Costs {
  const { wages, electricity, maintenance } = getBusiness(business).operating
  return { wages: wages * level, electricity: electricity * level, maintenance: maintenance * level }
}

export function totalOperatingCost(costs: Costs): number {
  return costs.wages + costs.electricity + costs.maintenance
}

export function upgradeCost(business: BusinessId, currentLevel: number): number {
  return Math.ceil(getBusiness(business).cost * (currentLevel + 2) * 15 / 100)
}

export function salvageValue(building: Building): number {
  let cost = getBusiness(building.business).cost
  for (let level = 1; level < building.level; level++) cost += upgradeCost(building.business, level)
  return Math.floor(cost / 2)
}
