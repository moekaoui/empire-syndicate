import { resourceIds, resources } from '../domain/economy'
import type { Economy, Inventory } from '../domain/economy'
import { legacyLandPrices, tuning } from '../domain/tuning'
import { expansionPlots } from '../domain/empire'
import {
  automationMs, capacity, completedOpeningOrders, dayMs, emptyBusinessStats, entryKinds, ledgerLimit, loanMax, ownedPlots,
  staffingOptions, wageOptions,
} from '../domain/management'
import type { Entry, Loan, Management, Rule, Site } from '../domain/management'
import { isInteger, isRecord, readCounters } from './validation'

function readSite(value: unknown): Site | undefined {
  if (!isRecord(value) || !isInteger(value.condition) || value.condition > 1000 ||
      typeof value.autoRepair !== 'boolean') return
  const staffing = staffingOptions.find(level => level === value.staffing)
  const wageRate = wageOptions.find(rate => rate === value.wageRate)
  const stats = readCounters(value.stats, Object.keys(emptyBusinessStats) as (keyof Site['stats'])[])
  if (!staffing || !wageRate || !stats || stats.completed > stats.attempted) return
  return { staffing, wageRate, stats, condition: value.condition, autoRepair: value.autoRepair }
}

function readLoan(value: unknown, settledAt: number, version: number): Loan | null | undefined {
  if (value === null) return null
  const loan = readCounters(value, ['principal', 'duePrincipal', 'interestDue', 'installment', 'nextDueAt', 'missed'])
  if (!loan || loan.principal < 1 || loan.principal > loanMax || loan.duePrincipal > loan.principal ||
      loan.installment < 1 || loan.installment > loanMax || loan.nextDueAt <= settledAt ||
      loan.nextDueAt > settledAt + dayMs) return
  const rateBps = version < 4 ? tuning.bank.legacyBps : isRecord(value) ? value.rateBps : undefined
  if (!isInteger(rateBps) || !rateBps || rateBps > 10_000) return
  return { ...loan, rateBps }
}

function readRule(value: unknown, space: number, settledAt: number): Rule | undefined {
  if (!isRecord(value) || typeof value.buyEnabled !== 'boolean' || typeof value.sellEnabled !== 'boolean') return
  const limits = readCounters(value, ['buyBelow', 'sellAbove', 'dailyLimit', 'day', 'spent'])
  if (!limits || limits.buyBelow > space || limits.sellAbove > space || limits.day > Math.floor(settledAt / dayMs) ||
      (value.buyEnabled && value.sellEnabled && limits.buyBelow > limits.sellAbove)) return
  return { ...limits, buyEnabled: value.buyEnabled, sellEnabled: value.sellEnabled }
}

function readLedger(value: unknown, settledAt: number): Entry[] | undefined {
  if (!Array.isArray(value) || value.length > ledgerLimit) return
  const entries: Entry[] = []
  for (const row of value) {
    if (!isRecord(row) || !isInteger(row.at) || row.at > settledAt || typeof row.amount !== 'number' ||
        !Number.isSafeInteger(row.amount) || typeof row.description !== 'string' || row.description.length > 160) return
    const kind = entryKinds.find(id => id === row.kind)
    if (!kind) return
    entries.push({ at: row.at, kind, amount: row.amount, description: row.description })
  }
  return entries
}

export function readManagement(
  raw: unknown, buildings: Economy['buildings'], inventory: Inventory, settledAt: number, version: number,
): Management | undefined {
  if (!isRecord(raw) || typeof raw.allowGrid !== 'boolean' || !isRecord(raw.sites) ||
      !isRecord(raw.rules) || !isRecord(raw.origin)) return
  const counters = readCounters(raw, ['extraPlots', 'cashReserve', 'nextAutomationAt', 'interestPaid', 'recoveries'])
  if (!counters || counters.extraPlots > expansionPlots.length || counters.nextAutomationAt > settledAt + automationMs) return
  const owns = ownedPlots(counters.extraPlots)
  const progression = version < 4 ? {
    hubLevel: 0,
    hubInvestment: 0,
    freightDay: Math.floor(settledAt / dayMs),
    freightUsed: 0,
    automaticFreightUsed: 0,
  } : readCounters(raw, ['hubLevel', 'hubInvestment', 'freightDay', 'freightUsed', 'automaticFreightUsed'])
  if (!progression || progression.hubLevel >= tuning.freight.hubs.length ||
      progression.freightDay > Math.floor(settledAt / dayMs) || (progression.hubLevel === 0) !== (progression.hubInvestment === 0)) return
  const landInvestments: unknown = version < 4 ? legacyLandPrices.slice(0, counters.extraPlots) : raw.landInvestments
  if (!Array.isArray(landInvestments) || landInvestments.length !== counters.extraPlots ||
      !landInvestments.every(price => isInteger(price) && price > 0)) return
  const shipments: Management['shipments'] = {}
  if (version >= 4) {
    if (!isRecord(raw.shipments)) return
    for (const resource of resourceIds) {
      if (!Object.hasOwn(raw.shipments, resource)) continue
      const usage = readCounters(raw.shipments[resource], ['total', 'automatic'])
      if (!usage || usage.automatic > usage.total) return
      shipments[resource] = usage
    }
    const total = resourceIds.reduce((sum, id) => sum + (shipments[id]?.total ?? 0) * resources[id].price, 0)
    const auto = resourceIds.reduce((sum, id) => sum + (shipments[id]?.automatic ?? 0) * resources[id].price, 0)
    // Shipments count units, while the network tracks the reference value charged at dispatch.
    // A tuning update may change base prices without granting or using up existing capacity.
    if (Object.keys(shipments).length !== Object.keys(raw.shipments).length ||
        !Number.isSafeInteger(total) || !Number.isSafeInteger(auto) ||
        progression.automaticFreightUsed > progression.freightUsed) return
  }
  const loan = readLoan(raw.loan, settledAt, version)
  const ledger = readLedger(raw.ledger, settledAt)
  if (loan === undefined || !ledger) return

  const sites: Management['sites'] = {}
  for (const { id } of owns) {
    if (!Object.hasOwn(raw.sites, id)) continue
    const site = readSite(raw.sites[id])
    if (!site || !buildings[id]) return
    sites[id] = site
  }
  if (Object.keys(sites).length !== Object.keys(raw.sites).length ||
      Object.keys(buildings).some(id => !owns.some(plot => plot.id === id))) return

  const openingOrders: Management['openingOrders'] = {}
  if (raw.openingOrders !== undefined) {
    if (!isRecord(raw.openingOrders)) return
    for (const resource of resourceIds) {
      if (!Object.hasOwn(raw.openingOrders, resource)) continue
      const units = raw.openingOrders[resource]
      if (!isInteger(units) || units > tuning.openingOrders.units) return
      openingOrders[resource] = units
    }
    if (Object.keys(openingOrders).length !== Object.keys(raw.openingOrders).length ||
        completedOpeningOrders(openingOrders) > tuning.openingOrders.slots) return
  }

  const rules: Management['rules'] = {}
  const origin: Management['origin'] = {}
  for (const resource of resourceIds) {
    if (Object.hasOwn(raw.rules, resource)) {
      const rule = readRule(raw.rules[resource], capacity(counters.extraPlots, progression.hubLevel), settledAt)
      if (!rule || ((rule.buyEnabled || rule.sellEnabled) && counters.nextAutomationAt <= settledAt)) return
      rules[resource] = rule
    }
    if (!Object.hasOwn(raw.origin, resource)) continue
    const provenance = raw.origin[resource]
    if (!isRecord(provenance)) return
    const known: NonNullable<Management['origin'][typeof resource]> = {}
    let tracked = 0
    for (const { id } of owns) {
      if (!Object.hasOwn(provenance, id)) continue
      const units = provenance[id]
      if (!isInteger(units) || !sites[id]) return
      known[id] = units
      tracked += units
    }
    if (tracked > inventory[resource] || Object.keys(known).length !== Object.keys(provenance).length) return
    origin[resource] = known
  }
  if (Object.keys(rules).length !== Object.keys(raw.rules).length ||
      Object.keys(origin).length !== Object.keys(raw.origin).length) return
  const profile = readCounters(raw.localMarket, ['seed', 'startsAt'])
  const localMarket = profile && profile.seed <= 0xffff_ffff ? profile : undefined
  return { ...counters, ...progression, landInvestments, shipments, openingOrders, allowGrid: raw.allowGrid, sites, rules, loan, ledger, origin,
    ...(localMarket && { localMarket }) }

}
