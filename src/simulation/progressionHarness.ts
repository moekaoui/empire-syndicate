import { createEconomy, getBusiness, resourceIds, upgradeCost } from '../domain/economy'
import type { BusinessId, Economy, ResourceId } from '../domain/economy'
import { expansionPlots } from '../domain/empire'
import { capacity, dayMs, loanMax, loanMin, ownedPlots } from '../domain/management'
import { financialSummary, transact } from './actions'
import type { Action } from './actions'
import { distress } from './banking'

import type { EconomicEvent } from '../domain/economicEvents'
import { withMarketEvents, withoutMarketEvents } from './marketState'

export const progressionStart = 1_800_057_600_000
const checkpoints = [1, 3, 7, 14, 30, 90, 180, 365]
const hour = 3_600_000

const profiles = {
  casual: { visits: [20], weekdays: true, manual: true, plan: ['logging', 'farm', 'coalMine', 'powerPlant', 'ironMine'], open: 2, reserve: 850_000, upgrades: 3, expanding: false, borrowing: false },
  active: { visits: [8, 19], weekdays: false, manual: true, plan: ['logging', 'farm', 'ironMine', 'coalMine', 'sawmill', 'powerPlant', 'foodPlant', 'steelMill'], open: 3, reserve: 750_000, upgrades: 5, expanding: true, borrowing: false },
  optimized: { visits: [7, 13, 21], weekdays: false, manual: true, plan: ['logging', 'sawmill', 'farm', 'foodPlant', 'coalMine', 'powerPlant', 'ironMine', 'steelMill', 'farm', 'logging', 'ironMine'], open: 3, reserve: 900_000, upgrades: 6, expanding: true, borrowing: false },
  passive: { visits: [18], weekdays: false, manual: false, plan: ['logging', 'farm'], open: 2, reserve: 800_000, upgrades: 1, expanding: false, borrowing: false },
  debtHeavy: { visits: [20], weekdays: false, manual: true, plan: ['steelMill', 'sawmill', 'powerPlant', 'logging', 'coalMine', 'ironMine', 'farm', 'foodPlant'], open: 3, reserve: 350_000, upgrades: 5, expanding: true, borrowing: true },
  diversified: { visits: [10, 21], weekdays: false, manual: true, plan: ['coalMine', 'powerPlant', 'farm', 'foodPlant', 'logging', 'sawmill', 'ironMine', 'steelMill'], open: 3, reserve: 850_000, upgrades: 4, expanding: true, borrowing: false },
} satisfies Record<string, {
  visits: number[]; weekdays: boolean; manual: boolean; plan: BusinessId[]; open: number;
  reserve: number; upgrades: number; expanding: boolean; borrowing: boolean
}>

type Profile = typeof profiles[keyof typeof profiles]
export interface ProgressionDriver {
  worldSeed?: number
  eventsAt?: (at: number) => readonly EconomicEvent[]
  trackDay?: (profile: string, day: number, netWorth: number) => void
  normalSale?: (state: Economy, id: ResourceId, at: number) => number
  infrastructure?: (state: Economy, at: number, reserve: number) => Economy
  credit?: (state: Economy) => number
  warehouse?: (state: Economy) => number
  hubLevel?: (state: Economy) => number
  upgradeWorthwhile?: (state: Economy, resource: ResourceId, at: number) => boolean
}

function buildSites(state: Economy, profile: Profile, at: number, limit: number) {
  const existing = Object.keys(state.buildings).length
  let missing = profile.plan.slice(existing, limit)
  for (const plot of ownedPlots(state.management.extraPlots)) {
    if (state.buildings[plot.id] || missing.length === 0) continue
    const business = missing[0]
    if (!business || state.cashCents - getBusiness(business).cost < profile.reserve) break
    state = transact(state, at, { kind: 'construct', plot: plot.id, business }).state
    missing = missing.slice(1)
  }
  return state
}

function ruleOrders(state: Economy, at: number, manual: boolean, warehouse: number) {
  const counts = resourceIds.map(id => {
    let made = 0
    let used = 0
    for (const building of Object.values(state.buildings)) {
      const business = getBusiness(building.business)
      made += business.output.resource === id ? business.output.quantity * building.level : 0
      used += (business.inputs[id] ?? 0) * building.level
    }
    return { id, made, used }
  })
  for (const { id, made, used } of counts) {
    if (!made && !used) continue
    const buyBelow = Math.min(Math.floor(warehouse / 7), used * 5)
    const sellAbove = Math.min(Math.floor(warehouse / 5), buyBelow + (manual ? Math.max(24, Math.min(70, made * 3)) : 4))
    state = transact(state, at, { kind: 'rule', resource: id, rule: {
      buyBelow, sellAbove, buyEnabled: used > made, sellEnabled: made > 0,
      dailyLimit: Math.max(400_000, Math.min(5_000_000, used * 400_000)),
    } }).state
  }
  return state
}

export function simulateProgression(lastDay: number, driver: ProgressionDriver = {}) {
  const start = progressionStart
  const results = []
  for (const [name, profile] of Object.entries(profiles)) {
    let state = createEconomy(start)
    if (driver.worldSeed !== undefined) state.management.marketSeed = driver.worldSeed
    let previous = start
    let placed = 0
    let skipped = 0
    let lostHours = 0
    let logins = 0
    let loansIssued = 0
    let highestDebt = 0
    let saturationDay: number | undefined
    let lastSiteDay: number | undefined
    let maxHubDay: number | undefined
    function action(at: number, order: Action) { state = transact(state, at, order).state }

    function visit(at: number, initial = false) {
      if (driver.eventsAt) state = withMarketEvents(withoutMarketEvents(state), driver.eventsAt(at))
      const result = transact(state, at, undefined, undefined, driver.worldSeed !== undefined)
      state = result.state
      placed += result.produced
      skipped += result.skipped
      lostHours += Math.max(0, (at - previous - dayMs) / hour)
      previous = at
      logins++
      if (profile.manual) {
        for (const id of resourceIds) {
          const keep = state.management.rules[id]?.buyBelow ?? 0
          const quantity = Math.min(state.inventory[id] - keep, driver.normalSale?.(state, id, at) ?? Infinity)
          if (quantity > 0) action(at, { kind: 'sell', resource: id, quantity })
        }
      }
      if (distress(state, at) && (state.cashCents < 150_000 || (state.management.loan?.missed ?? 0) >= 2)) {
        action(at, { kind: 'recover' })
      }
      if (profile.borrowing && !state.management.loan && (initial || state.cashCents < 1_100_000)) {
        const amount = Math.min(800_000, loanMax, driver.credit?.(state) ?? loanMax)
        if (amount >= loanMin) {
          action(at, { kind: 'borrow', amount, term: 7 })
          if (state.management.loan) {
            loansIssued++
            highestDebt = Math.max(highestDebt, amount)
          }
        }
      }
      if (profile.expanding && Object.keys(state.buildings).length === ownedPlots(state.management.extraPlots).length &&
          profile.plan.length > Object.keys(state.buildings).length) {
        const next = expansionPlots[state.management.extraPlots]
        if (next && state.cashCents > next.price + profile.reserve + 700_000) action(at, { kind: 'land', plot: next.id })
      }
      let sites = Object.keys(state.buildings).length
      const limit = initial ? profile.open : name === 'passive' ? 2 : Math.min(profile.plan.length, sites + 1)
      state = buildSites(state, profile, at, limit)
      if (sites !== Object.keys(state.buildings).length || initial) state = ruleOrders(state, at, profile.manual, driver.warehouse?.(state) ?? capacity(state.management.extraPlots))
      sites = Object.keys(state.buildings).length
      if (!initial && profile.expanding && sites >= 3 && driver.infrastructure) {
        state = driver.infrastructure(state, at, profile.reserve)
      }
      if (!initial && sites >= 3 && state.cashCents >= profile.reserve) {
        for (const { id } of ownedPlots(state.management.extraPlots)) {
          const site = state.buildings[id]
          if (!site || site.level >= profile.upgrades) continue
          if (driver.upgradeWorthwhile && !driver.upgradeWorthwhile(state, getBusiness(site.business).output.resource, at)) continue
          const cost = upgradeCost(site.business, site.level)
          if (state.cashCents < cost * 3 + profile.reserve) continue
          action(at, { kind: 'upgrade', plot: id })
          state = ruleOrders(state, at, profile.manual, driver.warehouse?.(state) ?? capacity(state.management.extraPlots))
          break
        }
      }
    }

    visit(start, true)
    // An opening half-hour lets the same funded sites generate and restock before the first normal visit.
    const opening = transact(state, start + hour / 2)
    state = opening.state
    placed += opening.produced
    skipped += opening.skipped
    const openingCash = Math.round(state.cashCents / 100)
    const openingWorth = Math.round(financialSummary(state, start + hour / 2).netWorth / 100)
    previous = start + hour / 2

    for (let day = 1; day <= lastDay; day++) {
      if (!(name === 'passive' && day % 3 !== 0) && !(profile.weekdays && (day % 7 === 6 || day % 7 === 0)) &&
          !(name === 'debtHeavy' && day % 7 === 0)) {
        for (const visitHour of profile.visits) visit(start + (day - 1) * dayMs + visitHour * hour)
      }
      if (lastSiteDay === undefined && Object.keys(state.buildings).length === profile.plan.length) lastSiteDay = day
      if (maxHubDay === undefined && (driver.hubLevel?.(state) ?? 0) === 5) maxHubDay = day
      if (saturationDay === undefined && Object.values(state.buildings).length === profile.plan.length &&
          Object.values(state.buildings).every(building => building.level >= profile.upgrades)) saturationDay = day
      driver.trackDay?.(name, day, financialSummary(state, previous).netWorth)
      if (!checkpoints.includes(day)) continue
      const worth = financialSummary(state, previous)
      results.push({
        profile: name, day, worth: Math.round(worth.netWorth / 100), cash: Math.round(state.cashCents / 100),
        debt: Math.round(worth.debt / 100), sites: Object.keys(state.buildings).length, plots: state.management.extraPlots + 5,
        placed, skipped, logins, lostHours: Math.round(lostHours), loansIssued, highestDebt: highestDebt / 100, hub: driver.hubLevel?.(state) ?? 0, recoveries: state.management.recoveries,
        saturationDay: saturationDay ?? null, lastSiteDay: lastSiteDay ?? null, maxHubDay: maxHubDay ?? null,
        openingWorth, openingCash, openingCycles: opening.produced,
      })
    }
  }
  return results
}
