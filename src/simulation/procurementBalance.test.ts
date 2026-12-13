import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { createEconomy, getBusiness, resourceIds, upgradeCost } from '../domain/economy'
import type { BusinessId } from '../domain/economy'
import { starterPlots } from '../domain/empire'
import { dayMs } from '../domain/management'
import { reservedUnits } from '../domain/procurement'
import { competitiveEventDraw } from '../server/worldMarket'
import { financialSummary, transact } from './actions'
import { eventCalendar } from './eventCalendar'
import { freightQuote } from './freight'
import { withMarketEvents } from './marketState'
import { applyProcurement } from './procurement'
import { procurementOffers } from './procurementCatalog'

const hour = 3_600_000
const start = 1_800_057_600_000
const policies = [
  { name: 'standard', visit: 8, cadence: 1, plan: ['logging', 'farm', 'ironMine'] },
  { name: 'tender', visit: 7, cadence: 1, plan: ['ironMine', 'coalMine', 'powerPlant'] },
  { name: 'recurring', visit: 18, cadence: 1, plan: ['farm', 'logging', 'coalMine'] },
  { name: 'diversified', visit: 14, cadence: 1, plan: ['logging', 'coalMine', 'farm', 'ironMine'] },
  { name: 'passive', visit: 20, cadence: 3, plan: ['logging', 'farm'] },
] satisfies { name: string; visit: number; cadence: number; plan: BusinessId[] }[]

function simulate(seed: string, size: number, days: number, enabled: boolean) {
  const marketSeed = createHash('sha256').update(seed).digest().readUInt32LE()
  const calendar = eventCalendar(start + dayMs, start, start + days * dayMs, competitiveEventDraw(seed))
  const players = Array.from({ length: size }, (_, index) => {
    const policy = policies[index % policies.length]!
    let state = createEconomy(start)
    state.management.marketSeed = marketSeed
    for (const [slot, business] of policy.plan.slice(0, 2).entries()) {
      state = transact(state, start, { kind: 'construct', plot: starterPlots[slot]!.id, business }).state
    }
    return { index, policy, state, previous: start, missedHours: 0, bids: 0, awards: 0, deliveryRevenue: 0, handling: 0, opportunity: 0, peakRep: 0 }
  })
  const roundBids = new Map<number, { index: number; price: number; standing: number; draw: string }[]>()
  const fixedAward = new Map<number, number>()
  const snapshots: { day: number; worth: number; defaults: number; completed: number }[] = []
  for (let day = 1; day <= days; day++) {
    const dayStart = start + (day - 1) * dayMs
    const arrivals = players.filter(player => day % player.policy.cadence === 0).map(player => ({
      player, at: dayStart + player.policy.visit * hour + (player.index % 4) * hour / 4,
    })).sort((a, b) => a.at - b.at)
    for (const { player, at } of arrivals) {
      let state = withMarketEvents(player.state, calendar.filter(event => event.endsAt > at - 4 * dayMs && event.beginsAt <= at))
      const pending = state.management.procurement?.pending
      let won: boolean | undefined
      if (pending && pending.offer.closesAt <= at) {
        const round = pending.offer.round
        if (!fixedAward.has(round)) {
          const valid = roundBids.get(round) ?? []
          const winner = valid.sort((a, b) => a.price - b.price || b.standing - a.standing || a.draw.localeCompare(b.draw))[0]!
          fixedAward.set(round, winner.index)
          players[winner.index]!.awards++
        }
        won = fixedAward.get(round) === player.index
      }
      const journal: import('../domain/management').Entry[] = []
      const deadline = state.management.procurement?.active?.dueAt ??
        (pending && won ? pending.offer.closesAt + pending.offer.deliveryHours * hour : Infinity)
      state = transact(state, at, undefined, deadline <= at ? journal : undefined, true, won).state
      for (const row of journal) {
        if (row.description.startsWith('Paid contract tranche')) player.deliveryRevenue += row.amount
        if (row.description.startsWith('Contract handling')) player.handling -= row.amount
      }
      const act = (order: import('./actions').Action) => { state = transact(state, at, order).state }
      player.missedHours += Math.max(0, (at - player.previous - dayMs) / hour)
      player.previous = at
      if (enabled) {
        const offers = procurementOffers(start, marketSeed, at, calendar)
        const procurement = state.management.procurement
        if (!procurement?.active && !procurement?.pending) {
          const choice = (player.policy.name === 'diversified' ? [...offers].sort((a, b) => b.minimumRep - a.minimumRep) : offers).find(offer =>
            (procurement?.reputation ?? 0) >= offer.minimumRep && offer.kind === (player.policy.name === 'tender' ? 'tender' : player.policy.name === 'recurring' ? 'recurring' : 'supply') &&
            (player.policy.name !== 'passive' || offer.resource === 'logs') && offer.closesAt > at &&
            Object.values(state.buildings).some(site => getBusiness(site.business).output.resource === offer.resource))
          if (choice) {
            if (choice.kind === 'tender') {
              const price = Math.max(choice.minimumBid, choice.unitCents - (player.index % 3) * 21)
              const standing = procurement?.reputation ?? 0
              if (!applyProcurement(state, at, { kind: 'contract-bid', offerId: choice.id, unitCents: price }, offers)) {
                const bids = roundBids.get(choice.round) ?? []
                bids.push({ index: player.index, price, standing,
                  draw: createHash('md5').update(`${seed}:${choice.round}:${player.index}`).digest('hex') })
                roundBids.set(choice.round, bids)
                player.bids++
              }
            } else if (player.policy.name === 'passive' || player.policy.name === 'recurring' ||
              (state.management.origin[choice.resource] && choice.unitCents * .96 > freightQuote(state.management, choice.resource, at, 1).net)) {
              applyProcurement(state, at, { kind: 'contract-accept', offerId: choice.id }, offers)
            }
          }
        }
        const active = state.management.procurement?.active
        if (active && player.policy.name !== 'passive') {
          const offerId = active.offer.id
          const resource = active.offer.resource
          const available = Object.values(state.management.origin[resource] ?? {}).reduce((a, b) => a + b, 0)
          const quantity = Math.min(available, active.offer.units - active.delivered - reservedUnits(state.management.procurement))
          if (quantity > 0) {
            if (!applyProcurement(state, at, { kind: 'contract-reserve', offerId, quantity }, offers)) {
              player.opportunity += freightQuote(state.management, resource, at, quantity).net
            }
          }
          const held = reservedUnits(state.management.procurement)
          if (active.opensAt <= at && held === active.offer.units - active.delivered) {
            const before = state.finance.revenue
            const freight = state.finance.freight
            applyProcurement(state, at, { kind: 'contract-deliver', offerId, quantity: held }, offers)
            player.deliveryRevenue += state.finance.revenue - before
            player.handling += state.finance.freight - freight
          }
        }
        player.peakRep = Math.max(player.peakRep, state.management.procurement?.reputation ?? 0)
      }
      for (const resource of resourceIds) {
        const quantity = state.inventory[resource]
        if (quantity > 0) act({ kind: 'sell', resource, quantity })
      }
      if (player.policy.name !== 'passive') {
        const count = Object.keys(state.buildings).length
        const next = player.policy.plan[count]
        if (next && state.cashCents >= getBusiness(next).cost + 900_000) {
          act({ kind: 'construct', plot: starterPlots[count]!.id, business: next })
        } else {
          const upgrade = Object.entries(state.buildings).find(([, site]) => site.level < 5 && state.cashCents > upgradeCost(site.business, site.level) * 3 + 900_000)
          if (upgrade) act({ kind: 'upgrade', plot: upgrade[0] as (typeof starterPlots)[number]['id'] })
        }
      }
      player.state = state
    }
    if ([1, 7, 30, 90, 365].includes(day)) snapshots.push({
      day,
      worth: players.reduce((sum, player) => sum + Math.round(financialSummary(player.state, player.previous).netWorth / 100), 0),
      defaults: players.reduce((sum, player) => sum + (player.state.management.procurement?.defaults ?? 0), 0),
      completed: players.reduce((sum, player) => sum + (player.state.management.procurement?.completed ?? 0), 0),
    })
  }
  return { enabled, seed, size, events: calendar.length, snapshots,
    players: players.map(player => {
      const stats = player.state.management.procurement
      return { policy: player.policy.name, index: player.index, worth: Math.round(financialSummary(player.state, player.previous).netWorth / 100),
        defaults: stats?.defaults ?? 0, completed: stats?.completed ?? 0, reputation: stats?.reputation ?? 0,
        forfeited: stats?.forfeited ?? 0, peakRep: player.peakRep, missedHours: Math.round(player.missedHours), bids: player.bids,
        awards: player.awards, deliveryRevenue: player.deliveryRevenue, handling: player.handling, opportunity: player.opportunity }
    }),
  }
}

it('compares procurement strategies in seeded worlds, including the approved 20-estate capacity', () => {
  const report = process.env.EMPIRE_PROCUREMENT_REPORT
  const results = (report ? ['cedar', 'tidewater'] : ['cedar']).flatMap(seed =>
    [1, 2, 5, 20].map(size => ({
      baseline: simulate(seed, size, report ? 365 : 7, false),
      procurement: simulate(seed, size, report ? 365 : 7, true),
    })))
  if (report) writeFileSync(report, JSON.stringify(results, null, 2))
  for (const { baseline, procurement } of results) {
    expect(procurement.players.filter(player => player.policy === 'passive').every(player => player.deliveryRevenue === 0)).toBe(true)
    expect(procurement.players.every(player => player.awards <= player.bids && player.reputation >= 0)).toBe(true)
    const before = baseline.snapshots.at(-1)!.worth
    expect(Math.abs(procurement.snapshots.at(-1)!.worth / before - 1)).toBeLessThan(.15)
  }
  expect(results.some(row => row.procurement.players.some(player => player.completed > 0))).toBe(true)
}, process.env.EMPIRE_PROCUREMENT_REPORT ? 1_200_000 : 60_000)
