export const plots = [
  { id: 'north-yard', name: 'North Yard', column: 1, row: 0 },
  { id: 'iron-crossing', name: 'Iron Crossing', column: 0, row: 1 },
  { id: 'central-works', name: 'Central Works', column: 1, row: 1 },
  { id: 'east-terminal', name: 'East Terminal', column: 2, row: 1 },
  { id: 'south-basin', name: 'South Basin', column: 1, row: 2 },
] as const

export type PlotId = (typeof plots)[number]['id']
export const maxEmpireNameLength = 40
export const startingCashCents = 2_500_000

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
