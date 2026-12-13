import type { ResourceId } from './economy'

const hour = 3_600_000

interface EventRule {
  weight: number
  durationHours: readonly [number, number]
  noticeHours: number
  resources: Partial<Record<ResourceId, number>>
  freight?: number
  headline: string
  article: string
}

export const eventRules = {
  construction: { weight: 1300, durationHours: [9, 15], noticeHours: 7,
    resources: { logs: 4, lumber: 9, steel: 8 }, headline: 'Building orders lift timber and steel',
    article: 'A new round of building work is supporting demand at lumber yards and steel depots. Producers may find stronger bids, while mills that buy timber face dearer inputs.' },
  energyCrisis: { weight: 620, durationHours: [6, 10], noticeHours: 0,
    resources: { energy: 13, coal: 6 }, headline: 'Power prices rise after an energy disruption',
    article: 'Grid energy has become more expensive. Sites that can draw on warehouse electricity may avoid the higher grid rate, while coal-burning utilities face a higher fuel quote.' },
  agriculture: { weight: 1150, durationHours: [10, 16], noticeHours: 5,
    resources: { grain: -11, food: -5 }, headline: 'Large harvest lowers grain prices',
    article: 'A surge in available grain has lowered the NPC quote. Farms face weaker bids. Food processors may benefit from cheaper grain, although finished-food bids have also softened.' },
  freight: { weight: 740, durationHours: [6, 11], noticeHours: 0,
    resources: {}, freight: 23, headline: 'Freight routes add temporary handling surcharges',
    article: 'Carriers are charging more to handle sales during a network disruption. NPC stocks and published shipment allowances remain available. Review the net payout before sending a large load.' },
  manufacturing: { weight: 1200, durationHours: [9, 15], noticeHours: 6,
    resources: { ironOre: 6, coal: 4, steel: 10 }, headline: 'Manufacturers bid up industrial materials',
    article: 'Factory demand is raising quotes for steel and its inputs. Integrated producers can compare what they gain from selling finished goods with what they earn by shipping their raw materials.' },
  recession: { weight: 820, durationHours: [10, 16], noticeHours: 0,
    resources: { logs: -4, lumber: -7, steel: -7, food: -5 }, headline: 'Industrial demand slows as buyers reduce orders',
    article: 'NPC bids have weakened across several finished goods. Keeping a cash reserve or reviewing automatic sell thresholds can help when current prices put pressure on margins.' },
  energyExpansion: { weight: 1050, durationHours: [10, 16], noticeHours: 8,
    resources: { energy: -11, coal: -4 }, headline: 'Expanded grid capacity lowers power quotes',
    article: 'More grid capacity has pushed electricity prices down. Grid-dependent sites can review their margins. Utilities may see lower sale prices as well as slightly cheaper coal.' },
} as const satisfies Record<string, EventRule>

export type EventKind = keyof typeof eventRules
export const eventKinds = Object.keys(eventRules) as EventKind[]
export const marketEventsConfig = {
  slotMs: 36 * hour,
  cooldownMs: 7 * hour,
  openingGraceMs: 12 * hour,
  archiveMs: 21 * 24 * hour,
  priceRampMs: hour,
  maxResourcePercent: 13,
  maxFreightPercent: 23,
} as const

export interface EconomicEvent {
  kind: EventKind
  beginsAt: number
  endsAt: number
  announcedAt: number
}

export interface MarketPublication {
  enabled: boolean
  asOf: number
  events: EconomicEvent[]
}

export interface LocalMarket {
  seed: number
  startsAt: number
}
