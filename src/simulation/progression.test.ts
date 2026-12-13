import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { capacity, dayMs, hub } from '../domain/management'
import { tuning } from '../domain/tuning'
import { transact } from './actions'
import { creditLimit } from './banking'
import { standardFreight } from './freight'
import type { ProgressionDriver } from './progressionHarness'
import { simulateProgression } from './progressionHarness'

describe('scheduled progression', () => {
  it('runs six portfolios through calendar checkpoints', () => {
    const path = process.env.EMPIRE_PROGRESSION_REPORT
    const competitivePath = process.env.EMPIRE_COMPETITIVE_PROGRESSION_REPORT
    const driver: ProgressionDriver = {
      normalSale: (state, id, now) => standardFreight(state.management, id, now).remaining,
      warehouse: state => capacity(state.management.extraPlots, state.management.hubLevel),
      hubLevel: state => state.management.hubLevel,
      upgradeWorthwhile: (state, resource, now) => {
        const free = standardFreight(state.management, resource, now).automatic
        const fresh = standardFreight(state.management, resource, now + dayMs).automatic
        return free >= Math.ceil(fresh / 3)
      },
      credit: creditLimit,
      infrastructure: (state, now, reserve) => {
        const level = state.management.hubLevel + 1
        return level < tuning.freight.hubs.length && state.cashCents > hub(level).cost * 2 + reserve
          ? transact(state, now, { kind: 'hub', level }).state : state
      },
    }
    const rows = simulateProgression(path ? 365 : 7, driver)
    expect(new Set(rows.map(row => row.profile)).size).toBe(6)
    expect(rows.every(row => Number.isFinite(row.worth) && row.cash >= 0)).toBe(true)
    expect(rows.some(row => row.lostHours > 0)).toBe(true)
    expect(rows.every(row => row.openingCash >= 8000 && row.openingCycles >= 40)).toBe(true)
    const engagedNames = ['active', 'optimized', 'diversified']
    const opening = rows.filter(row => row.day === 1 && engagedNames.includes(row.profile))
    expect(opening).toHaveLength(3)
    expect(opening.every(row => row.worth >= 30_000 && row.worth <= 40_000)).toBe(true)
    const daySeven = rows.filter(row => row.day === 7)
    expect(daySeven.find(row => row.profile === 'active')?.worth).toBeGreaterThan(60_000)
    expect(daySeven.find(row => row.profile === 'passive')?.worth).toBeLessThan(60_000)
    if (path) {
      const before = {
        active: { 30: 419_401, 365: 11_068_167 },
        optimized: { 30: 372_334, 365: 10_701_471 },
        diversified: { 30: 391_750, 365: 13_544_032 },
      }
      for (const [profile, baseline] of Object.entries(before)) {
        const month = rows.find(row => row.day === 30 && row.profile === profile)?.worth ?? 0
        const year = rows.find(row => row.day === 365 && row.profile === profile)?.worth ?? 0
        expect(month).toBeGreaterThanOrEqual(300_000)
        expect(month).toBeLessThanOrEqual(500_000)
        expect(Math.abs(month / baseline[30] - 1)).toBeLessThan(.03)
        expect(year).toBeGreaterThanOrEqual(10_000_000)
        expect(Math.abs(year / baseline[365] - 1)).toBeLessThan(.005)
      }
    }
    if (path) writeFileSync(path, JSON.stringify(rows, null, 2))
    if (competitivePath) {
      const competitive = simulateProgression(365, { ...driver, worldSeed: 73 })
      expect(competitive.every(row => Number.isFinite(row.worth) && row.cash >= 0)).toBe(true)
      writeFileSync(competitivePath, JSON.stringify(competitive, null, 2))
    }
  }, process.env.EMPIRE_PROGRESSION_REPORT || process.env.EMPIRE_COMPETITIVE_PROGRESSION_REPORT ? 480_000 : 240_000)
})
