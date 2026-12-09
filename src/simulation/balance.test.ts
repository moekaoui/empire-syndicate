import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { businessIds, createEconomy, cycleMs, getBusiness, resourceIds } from '../domain/economy'
import type { BusinessId, Economy, ResourceId } from '../domain/economy'
import { expansionPlots, starterPlots } from '../domain/empire'
import { dayMs } from '../domain/management'
import { financialSummary, transact } from './actions'
import type { Action } from './actions'
import { marketEpochMs, marketQuote } from './market'
import { projectedMargin } from './production'

const start = 1_800_000_000_000
const strategies = {
  timber: ['logging', 'logging', 'sawmill', 'sawmill'],
  agriculture: ['farm', 'farm', 'foodPlant', 'foodPlant'],
  steel: ['ironMine', 'coalMine', 'steelMill', 'coalMine'],
  utilities: ['coalMine', 'coalMine', 'powerPlant', 'ironMine'],
  commodity: ['logging', 'logging', 'logging', 'logging'],
  importers: ['sawmill', 'foodPlant', 'steelMill', 'powerPlant'],
} satisfies Record<string, BusinessId[]>

function run(state: Economy, now: number, action: Action) {
  const result = transact(state, now, action)
  expect(result.error).toBeUndefined()
  return result.state
}

function setRules(state: Economy, businesses: BusinessId[]) {
  const ruleResources = new Map<ResourceId, { input: number; output: number }>()
  for (const resource of resourceIds) {
    const input = businesses.reduce((sum, id) => sum + (getBusiness(id).inputs[resource] ?? 0), 0)
    const output = businesses.reduce((sum, id) => {
      const product = getBusiness(id).output
      return sum + (product.resource === resource ? product.quantity : 0)
    }, 0)
    if (input || output) ruleResources.set(resource, { input, output })
  }
  for (const [resource, { input, output }] of ruleResources) {
    state = run(state, start, { kind: 'rule', resource, rule: {
      buyEnabled: input > output, buyBelow: input * 10,
      sellEnabled: output > 0, sellAbove: resource === 'energy' ? 50 : input * 10 + Math.min(input, output),
      dailyLimit: input * (dayMs / cycleMs) * 4000,
    } })
  }
  return state
}

describe('accelerated economic balance', () => {
  it('samples an entire pricing day for each standard industry', () => {
    const averages = businessIds.map(id => {
      const margins = Array.from({ length: 288 }, (_, epoch) => projectedMargin({
        business: id, level: 1, paused: false, nextCycleAt: start,
      }, start + epoch * marketEpochMs))
      return {
        industry: getBusiness(id).name,
        avg: Math.round(margins.reduce((sum, margin) => sum + margin, 0) / margins.length),
        min: Math.min(...margins),
        underwater: margins.filter(margin => margin < 0).length,
      }
    })
    if (process.env.EMPIRE_BALANCE_DIR) writeFileSync(process.env.EMPIRE_BALANCE_DIR + '/industries.json', JSON.stringify(averages, null, 2))
    expect(averages.every(row => row.avg >= 1500 && row.avg <= 4000)).toBe(true)
    for (const id of resourceIds) {
      let min = Infinity
      let max = 0
      for (let day = 0; day < 30; day++) {
        const time = start + day * dayMs + day * marketEpochMs
        min = Math.min(min, marketQuote(id, time).buy)
        max = Math.max(max, marketQuote(id, time).sell)
      }
      expect(max).toBeLessThanOrEqual(min)
    }
  })

  it('runs six automated portfolios for 24 hours, 7 days, and 30 days', () => {
    const rows = []
    for (const [strategy, businesses] of Object.entries(strategies)) {
      let state = createEconomy(start)
      starterPlots.slice(0, businesses.length).forEach(({ id }, index) => {
        const business = businesses[index]
        if (business) state = run(state, start, { kind: 'construct', plot: id, business })
      })
      state = setRules(state, businesses)
      let produced = 0
      let blocked = 0
      for (let day = 1; day <= 30; day++) {
        const now = start + day * dayMs
        const settled = transact(state, now)
        state = settled.state
        produced += settled.produced
        blocked += settled.skipped
        for (const next of expansionPlots.slice(state.management.extraPlots)) {
          if (state.cashCents <= next.price + 1_000_000) break
          state = run(state, now, { kind: 'land', plot: next.id })
        }
        if ([1, 7, 30].includes(day)) {
          const result = financialSummary(state, now)
          expect(state.cashCents).toBeGreaterThanOrEqual(0)
          expect(Object.values(state.inventory).every(value => value >= 0)).toBe(true)
          rows.push({ strategy, day, cash: Math.round(state.cashCents / 100), worth: Math.round(result.netWorth / 100),
            made: produced, blocked, land: state.management.extraPlots, profit: Math.round(result.profit / 100) })
        }
      }
      expect(state.finance.revenue).toBeGreaterThan(0)
    }
    const finalValues = rows.filter(row => row.day === 30).map(row => row.worth)
    expect(Math.min(...finalValues)).toBeGreaterThan(1_000_000)
    expect(Math.max(...finalValues) / Math.min(...finalValues)).toBeLessThan(1.5)
    expect(Math.max(...rows.filter(row => row.day === 1).map(row => row.land))).toBeLessThan(expansionPlots.length)
    if (process.env.EMPIRE_BALANCE_DIR) writeFileSync(process.env.EMPIRE_BALANCE_DIR + '/portfolios.json', JSON.stringify(rows, null, 2))
  }, 90_000)
})
