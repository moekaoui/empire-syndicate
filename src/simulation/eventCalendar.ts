import { eventKinds, eventRules, marketEventsConfig } from '../domain/economicEvents'
import type { EconomicEvent, MarketPublication } from '../domain/economicEvents'
import type { ResourceId } from '../domain/economy'
import { tuning } from '../domain/tuning'

const hour = 3_600_000
const epoch = tuning.market.epochMs
const rules = marketEventsConfig
type Draw = (slot: number, channel: number) => number

export function localEventDraw(seed: number): Draw {
  return (slot, channel) => {
    let value = Math.imul(slot ^ seed ^ Math.imul(channel + 1, 0x9e3779b9), 0x85ebca6b)
    value = Math.imul(value ^ value >>> 13, 0xc2b2ae35)
    return (value ^ value >>> 16) >>> 0
  }
}

export function eventCalendar(startsAt: number, from: number, through: number, draw: Draw): EconomicEvent[] {
  const origin = Math.ceil(startsAt / epoch) * epoch
  const firstSlot = Math.max(0, Math.floor((from - origin) / rules.slotMs))
  const lastSlot = Math.floor((through - origin) / rules.slotMs)
  const events: EconomicEvent[] = []
  for (let slot = firstSlot; slot <= lastSlot; slot++) {
    let roll = draw(slot, 0) % 10_000
    const kind = eventKinds.find(key => {
      roll -= eventRules[key].weight
      return roll < 0
    })
    if (!kind) continue
    const rule = eventRules[kind]
    const [min, max] = rule.durationHours
    const duration = Math.min((min + draw(slot, 1) % (max - min + 1)) * hour, rules.slotMs - rules.cooldownMs)
    const room = Math.floor((rules.slotMs - rules.cooldownMs - duration) / epoch)
    const beginsAt = origin + slot * rules.slotMs + (draw(slot, 2) % (room + 1)) * epoch
    const endsAt = beginsAt + duration
    if (endsAt > from && beginsAt <= through) {
      events.push({ kind, beginsAt, endsAt, announcedAt: Math.max(origin, beginsAt - rule.noticeHours * hour) })
    }
  }
  return events
}

export function marketPublication(startsAt: number | null, now: number, draw: Draw): MarketPublication {
  if (startsAt === null) return { enabled: false, asOf: now, events: [] }
  const events = eventCalendar(startsAt, now - rules.archiveMs, now + rules.slotMs, draw)
    .filter(event => event.announcedAt <= now)
  return { enabled: true, asOf: now, events }
}

export function activeEconomicEvent(events: readonly EconomicEvent[] | undefined, at: number) {
  if (!events?.length) return
  // Sorted, non-overlapping slots make the last started item the only candidate.
  let first = 0
  let last = events.length
  while (first < last) {
    const middle = (first + last) >>> 1
    if (events[middle]!.beginsAt <= at) first = middle + 1
    else last = middle
  }
  const event = events[first - 1]
  return event && at < event.endsAt ? event : undefined
}

export function eventModifiers(event: EconomicEvent | undefined, resource: ResourceId, at?: number) {
  if (!event) return { resource: 0, freight: 0 }
  const rule = eventRules[event.kind]
  const value = (rule.resources as Partial<Record<ResourceId, number>>)[resource] ?? 0
  const cap = Math.max(-rules.maxResourcePercent, Math.min(rules.maxResourcePercent, value))
  // Phase in announced moves and phase out all resource moves at epoch
  // boundaries. A surprise can still move the quote immediately on arrival.
  const ramp = Math.max(1, Math.floor(Math.min(rules.priceRampMs, (event.endsAt - event.beginsAt) / 3) / epoch))
  const entered = at !== undefined && event.announcedAt < event.beginsAt ? Math.floor((at - event.beginsAt) / epoch) : ramp
  const remaining = at === undefined ? ramp : Math.floor((event.endsAt - at - 1) / epoch)
  const progress = Math.max(0, Math.min(ramp, entered, remaining))
  return {
    resource: Math.trunc(cap * progress / ramp),
    freight: 'freight' in rule ? Math.max(0, Math.min(rules.maxFreightPercent, rule.freight)) : 0,
  }
}
