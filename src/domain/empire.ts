import { tuning } from './tuning'

export const starterPlots = [
  { id: 'north-yard', name: 'North Yard', column: 1, row: 0 },
  { id: 'iron-crossing', name: 'Iron Crossing', column: 0, row: 1 },
  { id: 'central-works', name: 'Central Works', column: 1, row: 1 },
  { id: 'east-terminal', name: 'East Terminal', column: 2, row: 1 },
  { id: 'south-basin', name: 'South Basin', column: 1, row: 2 },
] as const

export const expansionPlots = [
  { id: 'pine-ridge', name: 'Pine Ridge', column: 2, row: 0, price: tuning.landPrices[0] },
  { id: 'west-landing', name: 'West Landing', column: 0, row: 2, price: tuning.landPrices[1] },
  { id: 'river-terminal', name: 'River Terminal', column: 2, row: 2, price: tuning.landPrices[2] },
  { id: 'highland', name: 'Highland', column: 3, row: 0, price: tuning.landPrices[3] },
  { id: 'rail-junction', name: 'Rail Junction', column: 3, row: 1, price: tuning.landPrices[4] },
  { id: 'outer-basin', name: 'Outer Basin', column: 3, row: 2, price: tuning.landPrices[5] },
] as const

export const plots = [...starterPlots, ...expansionPlots] as const

export type PlotId = (typeof plots)[number]['id']
export const maxEmpireNameLength = 40
export const startingCashCents = tuning.startingCash

export interface Empire {
  name: string
  cashCents: number
  selectedPlotId: PlotId
}

export function createEmpire(): Empire {
  return { name: 'Foundry District', cashCents: startingCashCents, selectedPlotId: 'central-works' }
}

export function isPlotId(value: unknown): value is PlotId {
  return plots.some(plot => plot.id === value)
}

export function normalizeEmpireName(value: string): string | null {
  const name = value.trim()
  return name.length > 0 && name.length <= maxEmpireNameLength ? name : null
}
