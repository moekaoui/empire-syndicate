import { describe, expect, it } from 'vitest'
import { createEmpire, isPlotId, normalizeEmpireName, starterPlots } from './empire'

describe('empire defaults', () => {
  it('starts with five unique plots and $25,000 in integer cents', () => {
    const empire = createEmpire()
    expect(starterPlots).toHaveLength(5)
    expect(new Set(starterPlots.map(plot => plot.id)).size).toBe(5)
    expect(isPlotId(empire.selectedPlotId)).toBe(true)
    expect(empire.cashCents).toBe(2_500_000)
  })

  it('trims names and rejects blank or overlong values', () => {
    expect(normalizeEmpireName('  River Works  ')).toBe('River Works')
    expect(normalizeEmpireName('   ')).toBeNull()
    expect(normalizeEmpireName('a'.repeat(40))).toHaveLength(40)
    expect(normalizeEmpireName('a'.repeat(41))).toBeNull()
  })
})
