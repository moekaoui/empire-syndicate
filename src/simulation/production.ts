import { createEconomy, cycleMs, offlineCapMs } from '../domain/economy'
import type { Building, Economy } from '../domain/economy'
import type { PlotId } from '../domain/empire'
import { automationMs, createSite, dayMs, ownedPlots } from '../domain/management'
import type { Entry } from '../domain/management'
import { journalEntries } from './ledger'
import { nextProcurementAt, settleProcurement } from './procurement'
import { loanDue, settleElapsedLoan } from './banking'
import { inspectSite, operateSite } from './site'
import { runAutomation } from './trading'

export function productionStatus(state: Economy, building: Building, now = state.settledAt) {
  const plot = ownedPlots(state.management.extraPlots).find(({ id }) => state.buildings[id] === building)
  const site = (plot && state.management.sites[plot.id]) || createSite()
  return inspectSite(state, building, site, now).status
}

export function projectedMargin(building: Building, now: number) {
  return inspectSite(createEconomy(now), building, createSite(), now).margin
}

export interface Settlement {
  state: Economy
  produced: number
  skipped: number
  capped: boolean
}

function nextAfter(time: number, interval: number, cutoff: number) {
  return time > cutoff ? time : time + (Math.floor((cutoff - time) / interval) + 1) * interval
}

export function hasAutomation(state: Economy) {
  return Object.values(state.management.rules).some(rule => rule.buyEnabled || rule.sellEnabled)
}

export function settle(state: Economy, now: number, journal?: Entry[], calendarDebt = false, tenderWon?: boolean): Settlement {
  const result: Settlement = { state, produced: 0, skipped: 0, capped: false }
  if (now <= state.settledAt) return result

  const cutoff = now - offlineCapMs
  result.capped = state.settledAt < cutoff
  const plots = ownedPlots(state.management.extraPlots)
  const automatic = hasAutomation(state)
  function edit() {
    if (result.state === state) {
      result.state = structuredClone(state)
      journalEntries(result.state.management, journal)
      result.state.settledAt = now
    }
    return result.state
  }

  if (result.capped) {
    const updated = edit()
    for (const { id } of plots) {
      const building = updated.buildings[id]
      if (building && !building.paused) building.nextCycleAt = nextAfter(building.nextCycleAt, cycleMs, cutoff)
    }
    const management = updated.management
    if (automatic) management.nextAutomationAt = nextAfter(management.nextAutomationAt, automationMs, cutoff)
    for (let at = nextProcurementAt(updated, tenderWon); at <= cutoff; at = nextProcurementAt(updated, tenderWon)) {
      if (calendarDebt) settleElapsedLoan(updated, at - 1)
      settleProcurement(updated, at, tenderWon)
    }
    if (management.loan) {
      if (calendarDebt) settleElapsedLoan(updated, cutoff)
      else management.loan.nextDueAt = nextAfter(management.loan.nextDueAt, dayMs, cutoff)
    }
  }

  for (;;) {
    const current = result.state
    const loanTime = current.management.loan?.nextDueAt ?? Infinity
    const tradeTime = automatic ? current.management.nextAutomationAt : Infinity
    const procurementTime = nextProcurementAt(current, tenderWon)
    let at = Math.min(loanTime, tradeTime, procurementTime)
    let plot: PlotId | undefined
    // Contract deadlines, debt, auto-trade and plots settle in that order.
    for (const { id } of plots) {
      const building = current.buildings[id]
      if (building && !building.paused && building.nextCycleAt < at) {
        at = building.nextCycleAt
        plot = id
      }
    }
    if (at > now) return result

    const updated = edit()
    if (!plot) {
      if (at === procurementTime) settleProcurement(updated, at, tenderWon)
      else if (at === loanTime) loanDue(updated, at)
      else {
        runAutomation(updated, at)
        updated.management.nextAutomationAt += automationMs
      }
      continue
    }

    const building = updated.buildings[plot]
    if (!building) continue
    building.nextCycleAt += cycleMs
    if (operateSite(updated, plot, building, at)) result.produced++
    else result.skipped++
  }
}
