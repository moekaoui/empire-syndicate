import { describe, expect, it } from 'vitest'
import { createEconomy, cycleMs, resourceIds } from '../domain/economy'
import { eventKinds, eventRules, marketEventsConfig } from '../domain/economicEvents'
import type { EconomicEvent } from '../domain/economicEvents'
import { dayMs } from '../domain/management'
import { competitiveEventDraw, publishWorldMarket } from '../server/worldMarket'
import { transact } from './actions'
import { activeEconomicEvent, eventCalendar, eventModifiers, localEventDraw, marketPublication } from './eventCalendar'
import { freightQuote } from './freight'
import { marketEpochMs, marketQuote } from './market'
import { withMarketEvents } from './marketState'

const epoch = 1_800_000_000_000
const end = epoch + 365 * dayMs
const hour = 3_600_000

describe('economic calendar', () => {
  it('has seven deterministic, non-overlapping event patterns with a bounded cooldown', () => {
    const draw = competitiveEventDraw('a private seed for tests')
    const a = eventCalendar(epoch, epoch, end, draw)
    const b = eventCalendar(epoch, epoch, end, competitiveEventDraw('a different seed'))
    expect(a).toEqual(eventCalendar(epoch, epoch, end, draw))
    expect(a).not.toEqual(b)
    expect(new Set(a.map(event => event.kind))).toEqual(new Set(eventKinds))
    for (const [i, event] of a.entries()) {
      expect(event.beginsAt % marketEpochMs).toBe(0)
      expect(event.announcedAt).toBeLessThanOrEqual(event.beginsAt)
      expect((event.endsAt - event.beginsAt) / hour).toBeGreaterThanOrEqual(eventRules[event.kind].durationHours[0])
      if (i) expect(event.beginsAt - a[i - 1]!.endsAt).toBeGreaterThanOrEqual(marketEventsConfig.cooldownMs)
      for (const id of resourceIds) {
        const change = eventModifiers(event, id)
        expect(Math.abs(change.resource)).toBeLessThanOrEqual(marketEventsConfig.maxResourcePercent)
        expect(change.freight).toBeLessThanOrEqual(marketEventsConfig.maxFreightPercent)
      }
    }
  })

  it('publishes advance notices only after announcement and surprises only at their start', () => {
    const draw = localEventDraw(77)
    const events = eventCalendar(epoch, epoch, end, draw)
    const known = events.find(event => event.announcedAt < event.beginsAt)!
    const surprise = events.find(event => event.kind === 'energyCrisis')!
    const shows = (event: EconomicEvent, at: number) => marketPublication(epoch, at, draw).events.some(item => item.kind === event.kind && item.beginsAt === event.beginsAt)
    expect(shows(known, known.announcedAt - 1)).toBe(false)
    expect(shows(known, known.announcedAt)).toBe(true)
    expect(shows(surprise, surprise.beginsAt - 1)).toBe(false)
    expect(shows(surprise, surprise.beginsAt)).toBe(true)
    expect(shows(surprise, surprise.endsAt + marketEventsConfig.archiveMs)).toBe(false)
    expect(publishWorldMarket({ startsAt: null, secret: 'private' }, epoch)).toEqual({ enabled: false, asOf: epoch, events: [] })
    expect(activeEconomicEvent(events, surprise.beginsAt)).toEqual(surprise)
    expect(activeEconomicEvent(events, surprise.endsAt)).toBeUndefined()
  })

  it('eases prices across predictable starts and ends while keeping surprise starts immediate', () => {
    const planned = { kind: 'manufacturing', announcedAt: epoch - hour, beginsAt: epoch, endsAt: epoch + 9 * hour } as const
    expect(eventModifiers(planned, 'steel', epoch).resource).toBe(0)
    expect(eventModifiers(planned, 'steel', epoch + hour).resource).toBe(10)
    expect(eventModifiers(planned, 'steel', planned.endsAt - 1).resource).toBe(0)
    const surprise = { ...planned, kind: 'energyCrisis', announcedAt: epoch } as const
    expect(eventModifiers(surprise, 'energy', epoch).resource).toBe(13)
  })

  it('charges grid power at the historical cycle time and never applies the return price retroactively', () => {
    const t = epoch + 4 * marketEpochMs
    const crisis = { kind: 'energyCrisis', announcedAt: epoch + marketEpochMs, beginsAt: epoch + marketEpochMs, endsAt: t - marketEpochMs } as const
    const built = transact(createEconomy(epoch), epoch, { kind: 'construct', plot: 'north-yard', business: 'logging' }).state
    const result = transact(withMarketEvents(built, [crisis]), t)
    let expected = 0
    for (let at = epoch + cycleMs; at <= t; at += cycleMs) expected += marketQuote('energy', at, 0, [crisis]).buy
    expect(result.state.finance.electricity).toBe(expected)
    expect(result.state.finance.electricity).toBeGreaterThan(transact(built, t).state.finance.electricity)
    expect(marketQuote('energy', t, 0, [crisis])).toEqual(marketQuote('energy', t))
    expect(marketQuote('energy', crisis.beginsAt, 0, [crisis]).buy).toBeGreaterThan(marketQuote('energy', crisis.beginsAt).buy)
  })

  it('raises freight fees without restricting NPC stock or creating a split-order gain', () => {
    const event = { kind: 'freight', beginsAt: epoch, announcedAt: epoch, endsAt: epoch + hour } as const
    const state = withMarketEvents(createEconomy(epoch), [event])
    const normal = freightQuote(createEconomy(epoch).management, 'logs', epoch, 40)
    const current = freightQuote(state.management, 'logs', epoch, 40)
    expect(current.gross).toBe(normal.gross)
    expect(current.fee).toBeGreaterThan(normal.fee)
    expect(current.fee).toBe(freightQuote(state.management, 'logs', epoch, 20).fee * 2)
    expect(transact(state, epoch, { kind: 'buy', quantity: 20, resource: 'logs' }).state.inventory.logs).toBe(20)
  })
})
