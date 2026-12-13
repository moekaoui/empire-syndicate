import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { capacity, dayMs, hub } from '../domain/management'
import { marketEventsConfig } from '../domain/economicEvents'
import { competitiveEventDraw } from '../server/worldMarket'
import { resourceIds } from '../domain/economy'
import { tuning } from '../domain/tuning'
import { transact } from './actions'
import { creditLimit } from './banking'
import { eventCalendar, marketPublication } from './eventCalendar'
import { standardFreight } from './freight'
import { marketEpochMs, marketQuote } from './market'
import { progressionStart, simulateProgression } from './progressionHarness'
import type { ProgressionDriver } from './progressionHarness'

it('simulates approved portfolios with seeded living markets and bounds spot resale', () => {
  const report = process.env.EMPIRE_LIVING_REPORT
  const seeds = process.env.EMPIRE_LIVING_SEEDS?.split(',') ?? ['freight-and-power', 'construction-cycle', 'agricultural-cycle']
  const days = report ? 365 : 7
  const startsAt = progressionStart + marketEventsConfig.openingGraceMs
  const driver: ProgressionDriver = {
    worldSeed: 73,
    normalSale: (state, id, now) => standardFreight(state.management, id, now).remaining,
    warehouse: state => capacity(state.management.extraPlots, state.management.hubLevel),
    hubLevel: state => state.management.hubLevel,
    credit: creditLimit,
    upgradeWorthwhile: (state, resource, now) => {
      const free = standardFreight(state.management, resource, now).automatic
      const fresh = standardFreight(state.management, resource, now + dayMs).automatic
      return free >= Math.ceil(fresh / 3)
    },
    infrastructure: (state, now, reserve) => {
      const level = state.management.hubLevel + 1
      return level < tuning.freight.hubs.length && state.cashCents > hub(level).cost * 2 + reserve
        ? transact(state, now, { kind: 'hub', level }).state : state
    },
  }

  const results = (report ? [null, ...seeds] : seeds.slice(0, 1)).map(seed => {
    const draw = competitiveEventDraw(seed ?? '')
    const calendar = seed ? eventCalendar(startsAt, progressionStart, progressionStart + days * dayMs, draw) : []
    const daily: Record<string, number[]> = {}
    const rows = simulateProgression(days, {
      ...driver,
      ...(seed && { eventsAt: at => marketPublication(startsAt, at, draw).events }),
      trackDay: (profile, _day, worth) => { (daily[profile] ??= []).push(worth) },
    })
    expect(rows.every(row => row.cash >= 0 && Number.isFinite(row.worth))).toBe(true)
    const volatility = Object.fromEntries(Object.entries(daily).map(([profile, points]) => {
      const returns = points.slice(1).map((value, index) => (value - points[index]!) / Math.max(1, points[index]!) * 100)
      const mean = returns.reduce((a, b) => a + b, 0) / Math.max(1, returns.length)
      return [profile, Math.sqrt(returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, returns.length))]
    }))
    let maxSpotMargin = -Infinity
    let maxBoundaryMargin = -Infinity
    let maxPredictableBoundaryMargin = -Infinity
    for (const event of calendar) for (const id of resourceIds) {
      for (const at of [event.beginsAt, event.endsAt - marketEpochMs]) {
        const quote = marketQuote(id, at, driver.worldSeed, calendar)
        maxSpotMargin = Math.max(maxSpotMargin, quote.sell - quote.buy)
      }
      for (const edge of [event.beginsAt, event.endsAt]) {
        const buy = marketQuote(id, edge - marketEpochMs, driver.worldSeed, calendar).buy
        const gross = marketQuote(id, edge, driver.worldSeed, calendar).sell
        const net = gross - Math.ceil(gross * tuning.freight.standardBps / 10_000)
        maxBoundaryMargin = Math.max(maxBoundaryMargin, net - buy)
        if (edge === event.endsAt || event.announcedAt < event.beginsAt) {
          maxPredictableBoundaryMargin = Math.max(maxPredictableBoundaryMargin, net - buy)
        }
      }
    }
    if (calendar.length) {
      expect(maxSpotMargin).toBeLessThan(0)
      expect(maxPredictableBoundaryMargin).toBeLessThan(0)
    }
    return { seed, events: calendar.length, volatility, rows, maxSpotMargin, maxBoundaryMargin, maxPredictableBoundaryMargin }
  })
  if (report) writeFileSync(report, JSON.stringify(results, null, 2))
}, 480_000)
