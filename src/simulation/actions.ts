import { expansionPlots, normalizeEmpireName } from '../domain/empire'
import type { PlotId } from '../domain/empire'
import {
  buildingInvestment, businessIds, createEconomy, cycleMs, getBusiness, maxLevel, resourceIds, salvageValue, warehouseUsed,
  totalOperatingCost, upgradeCost,
} from '../domain/economy'
import type { BusinessId, Economy, ResourceId } from '../domain/economy'
import {
  automationMs, capacity, createSite, dayMs, hub, landValue, outstanding, ownedPlots, recoveryCash,
  staffingOptions, wageOptions,
} from '../domain/management'
import type { Entry, LoanTerm, Staffing, TradeRule, WageRate } from '../domain/management'
import { defaultProcurement } from './procurement'
import { distress, openLoan, payLoan } from './banking'
import { entry, inheritJournal, journalEntries } from './ledger'
import { inventoryLiquidation } from './freight'
import { tuning } from '../domain/tuning'
import { hasAutomation, settle } from './production'
import type { Settlement } from './production'
import { repairSite } from './site'
import { trade } from './trading'

export type Action =
  | { kind: 'rename'; name: string }
  | { kind: 'select'; plot: PlotId }
  | { kind: 'construct'; plot: PlotId; business: BusinessId }
  | { kind: 'upgrade'; plot: PlotId }
  | { kind: 'pause'; plot: PlotId; paused: boolean }
  | { kind: 'demolish'; plot: PlotId }
  | { kind: 'buy'; resource: ResourceId; quantity: number; limit?: number }
  | { kind: 'sell'; resource: ResourceId; quantity: number; limit?: number; minimumProceeds?: number }
  | { kind: 'staff'; plot: PlotId; staffing: Staffing; wageRate: WageRate; autoRepair: boolean }
  | { kind: 'repair'; plot: PlotId }
  | { kind: 'land'; plot: PlotId }
  | { kind: 'release-land'; plot: PlotId }
  | { kind: 'hub'; level: number }
  | { kind: 'policies'; allowGrid: boolean; cashReserve: number }
  | { kind: 'rule'; resource: ResourceId; rule: TradeRule }
  | { kind: 'borrow'; amount: number; term: LoanTerm }
  | { kind: 'repay'; full: boolean }
  | { kind: 'recover' }

interface ActionResult {
  state: Economy
  error?: string
}

function capital(state: Economy, now: number, amount: number, type: 'construction' | 'salvage', description: string) {
  const cash = state.cashCents + (type === 'salvage' ? amount : -amount)
  if (cash < 0) return 'Insufficient cash for this transaction.'
  if (!Number.isSafeInteger(cash) || !Number.isSafeInteger(state.finance[type] + amount)) {
    return 'This transaction would exceed the accounting limit.'
  }
  state.cashCents = cash
  state.finance[type] += amount
  entry(state.management, now, 'capital', type === 'salvage' ? amount : -amount, description)
}

function apply(state: Economy, now: number, action: Action): string | undefined {
  const management = state.management
  switch (action.kind) {
    case 'rename': {
      const name = normalizeEmpireName(action.name)
      if (name === null) return 'Enter an empire name between 1 and 40 characters.'
      state.name = name
      return
    }
    case 'buy':
      return trade(state, now, 'buy', action.resource, action.quantity, action.limit)
    case 'sell':
      return trade(state, now, 'sell', action.resource, action.quantity, action.limit, false, action.minimumProceeds)
    case 'policies':
      if (!Number.isSafeInteger(action.cashReserve) || action.cashReserve < 0) return 'Enter a valid cash reserve.'
      management.allowGrid = action.allowGrid
      management.cashReserve = action.cashReserve
      return
    case 'rule': {
      const rule = action.rule
      if (!resourceIds.includes(action.resource) || !Number.isSafeInteger(rule.buyBelow) ||
          !Number.isSafeInteger(rule.sellAbove) || !Number.isSafeInteger(rule.dailyLimit) ||
          rule.buyBelow < 0 || rule.sellAbove < 0 || rule.dailyLimit < 0 ||
          Math.max(rule.buyBelow, rule.sellAbove) > capacity(management.extraPlots, management.hubLevel) ||
          (rule.buyEnabled && rule.sellEnabled && rule.buyBelow > rule.sellAbove)) {
        return 'Use valid thresholds with the buy target at or below the sell threshold.'
      }
      const wasActive = hasAutomation(state)
      const day = Math.floor(now / dayMs)
      const previous = management.rules[action.resource]
      management.rules[action.resource] = { ...rule, day, spent: previous?.day === day ? previous.spent : 0 }
      if (!wasActive) management.nextAutomationAt = now + automationMs
      return
    }
    case 'borrow':
      return openLoan(state, now, action.amount, action.term)
    case 'repay':
      return payLoan(state, now, action.full)
    case 'hub': {
      if (action.level !== management.hubLevel + 1 || action.level >= tuning.freight.hubs.length) {
        return 'Choose the next logistics hub tier.'
      }
      const cost = hub(action.level).cost
      const error = capital(state, now, cost, 'construction', `Expanded logistics hub · Tier ${action.level}`)
      if (error) return error
      management.hubLevel = action.level
      management.hubInvestment += cost
      return
    }
    case 'land': {
      const land = expansionPlots[management.extraPlots]
      if (!land || land.id !== action.plot) return 'Only the next plot is available for purchase.'
      const error = capital(state, now, land.price, 'construction', `Bought land · ${land.name}`)
      if (error) return error
      management.extraPlots++
      management.landInvestments.push(land.price)
      state.selectedPlotId = land.id
      return
    }
    case 'release-land': {
      const last = expansionPlots[management.extraPlots - 1]
      const cost = management.landInvestments.at(-1)
      if (!last || last.id !== action.plot || !cost || state.buildings[last.id]) {
        return 'Only the last purchased plot can be sold, and it must be vacant.'
      }
      const space = capacity(management.extraPlots - 1, management.hubLevel)
      if (warehouseUsed(state) > space) return 'Free enough inventory space before selling this plot.'
      const error = capital(state, now, Math.floor(cost / 2), 'salvage', `Sold land · ${last.name}`)
      if (error) return error
      management.extraPlots--
      management.landInvestments.pop()
      for (const rule of Object.values(management.rules)) {
        rule.buyBelow = Math.min(rule.buyBelow, space)
        rule.sellAbove = Math.min(rule.sellAbove, space)
      }
      if (state.selectedPlotId === last.id) state.selectedPlotId = 'central-works'
      return
    }
    case 'recover': {
      if (!distress(state, now)) return 'The current estate is eligible to continue operating.'
      defaultProcurement(state, now)
      const reset = createEconomy(now)
      const pendingBond = management.procurement?.pending?.bond ?? 0
      reset.name = state.name
      reset.cashCents = Math.max(0, recoveryCash - pendingBond)
      const cashChange = reset.cashCents - state.cashCents
      inheritJournal(management, reset.management)
      if (management.marketSeed !== undefined) reset.management.marketSeed = management.marketSeed
      if (management.localMarket) reset.management.localMarket = management.localMarket
      if (management.marketEvents) reset.management.marketEvents = management.marketEvents
      if (management.procurement) reset.management.procurement = management.procurement
      reset.management.ledger = management.ledger
      reset.management.openingOrders = management.openingOrders
      reset.management.recoveries = management.recoveries + 1
      entry(reset.management, now, 'recovery', cashChange, 'Estate liquidated · restart funding')
      Object.assign(state, reset)
      return
    }
  }

  const { plot } = action
  const plotInfo = ownedPlots(management.extraPlots).find(candidate => candidate.id === plot)
  if (!plotInfo) return 'Purchase this plot before operating it.'
  if (action.kind === 'select') {
    state.selectedPlotId = plot
    return
  }

  const building = state.buildings[plot]
  if (action.kind === 'construct') {
    if (building) return 'This plot already has a business.'
    if (!businessIds.includes(action.business)) return 'Unknown business.'
    const definition = getBusiness(action.business)
    const error = capital(state, now, definition.cost, 'construction', `Built ${definition.name} · ${plotInfo.name}`)
    if (error) return error
    state.buildings[plot] = { business: action.business, level: 1, paused: false, nextCycleAt: now + cycleMs, investedCents: definition.cost }
    management.sites[plot] = createSite()
    state.selectedPlotId = plot
    return
  }

  if (!building) return 'Build a business on this plot first.'
  switch (action.kind) {
    case 'upgrade': {
      if (building.level >= maxLevel) return 'This business is already at its maximum level.'
      const cost = upgradeCost(building.business, building.level)
      const error = capital(state, now, cost, 'construction',
        `Upgraded business · ${plotInfo.name}`)
      if (error) return error
      building.investedCents = buildingInvestment(building) + cost
      building.level++
      building.nextCycleAt = now + cycleMs
      return
    }
    case 'pause':
      if (building.paused !== action.paused) {
        building.paused = action.paused
        building.nextCycleAt = now + cycleMs
      }
      return
    case 'staff': {
      if (!staffingOptions.includes(action.staffing) || !wageOptions.includes(action.wageRate)) {
        return 'Choose supported staffing and wage levels.'
      }
      const site = management.sites[plot] ??= createSite()
      site.staffing = action.staffing
      site.wageRate = action.wageRate
      site.autoRepair = action.autoRepair
      return
    }
    case 'repair':
      return repairSite(state, plot, now)
    case 'demolish': {
      const error = capital(state, now, salvageValue(building), 'salvage', `Demolished business · ${plotInfo.name}`)
      if (error) return error
      delete state.buildings[plot]
      delete management.sites[plot]
      for (const byPlot of Object.values(management.origin)) delete byPlot[plot]
      return
    }
  }
}

export function transact(state: Economy, now: number, action?: Action, journal?: Entry[], calendarDebt = false, tenderWon?: boolean): Settlement & ActionResult {
  const settlement = settle(state, now, journal, calendarDebt, tenderWon)
  if (!action || (action.kind === 'select' && settlement.state.selectedPlotId === action.plot)) return settlement
  const draft = structuredClone(settlement.state)
  draft.settledAt = Math.max(now, draft.settledAt)
  const actionEntries = journal ? [] as Entry[] : undefined
  journalEntries(draft.management, actionEntries)
  const error = apply(draft, draft.settledAt, action)
  if (!error && actionEntries) journal?.push(...actionEntries)
  return error ? { ...settlement, error } : { ...settlement, state: draft }
}

export function financialSummary(state: Economy, now: number) {
  const { finance, management } = state
  const operations = totalOperatingCost(finance)
  const expenses = finance.purchases + operations + finance.freight + (management.procurementLosses ?? 0)
  const profit = finance.revenue - expenses
  const assets = landValue(management) + Math.floor(management.hubInvestment / 2) + ownedPlots(management.extraPlots).reduce((sum, { id }) => {
    const building = state.buildings[id]
    return sum + (building ? salvageValue(building) : 0)
  }, 0)
  const goods = inventoryLiquidation(state, now, true)
  const debt = outstanding(management.loan)
  const bond = management.procurement?.active?.bond ?? management.procurement?.pending?.bond ?? 0
  return { operations, expenses, profit, assets, goods, debt, netWorth: state.cashCents + assets + goods + bond - debt }
}
