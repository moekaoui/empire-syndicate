import type { ProcurementState } from './procurement'
import type { EconomicEvent, LocalMarket } from './economicEvents'
import { expansionPlots, starterPlots } from './empire'
import type { PlotId } from './empire'
import { tuning } from './tuning'
import type { ResourceId } from './economy'

export const dayMs = 86_400_000
export const automationMs = tuning.automation.interval
export const ledgerLimit = 120
export const staffingOptions = [50, 75, 100, 125] as const
export type Staffing = (typeof staffingOptions)[number]
export const wageOptions = [85, 100, 115] as const
export type WageRate = (typeof wageOptions)[number]

export const emptyBusinessStats = {
  attempted: 0, completed: 0, produced: 0, wages: 0, electricity: 0, maintenance: 0,
  inputValue: 0, outputValue: 0, sales: 0,
}

export interface Site {
  staffing: Staffing
  wageRate: WageRate
  condition: number
  autoRepair: boolean
  stats: typeof emptyBusinessStats
}

export function createSite(): Site {
  return { staffing: 100, wageRate: 100, condition: 1000, autoRepair: true, stats: { ...emptyBusinessStats } }
}

export const loanTerms = [3, 7, 14] as const
export type LoanTerm = (typeof loanTerms)[number]
export const loanFeePercent = tuning.bank.feePercent
export const loanMin = tuning.bank.min
export const loanMax = tuning.bank.max
export const recoveryCash = tuning.bank.recoveryCash

export interface Loan {
  principal: number
  duePrincipal: number
  interestDue: number
  installment: number
  nextDueAt: number
  missed: number
  rateBps: number
}

export interface TradeRule {
  buyBelow: number
  sellAbove: number
  dailyLimit: number
  buyEnabled: boolean
  sellEnabled: boolean
}
export interface Rule extends TradeRule {
  day: number
  spent: number
}

export const defaultRule: TradeRule = { buyBelow: tuning.automation.defaultBuy, sellAbove: tuning.automation.defaultSell, dailyLimit: tuning.automation.defaultBudget, buyEnabled: false, sellEnabled: false }

export const entryKinds = ['trade', 'freight', 'opening-order', 'operations', 'repair', 'capital', 'loan', 'principal', 'interest', 'recovery', 'bond'] as const
export type EntryKind = (typeof entryKinds)[number]
export interface Entry {
  at: number
  kind: EntryKind
  amount: number
  description: string
}

export interface Management {
  procurementLosses?: number
  procurement?: ProcurementState
  marketSeed?: number
  localMarket?: LocalMarket
  marketEvents?: readonly EconomicEvent[]
  extraPlots: number
  openingOrders: Partial<Record<ResourceId, number>>
  landInvestments: number[]
  hubLevel: number
  hubInvestment: number
  freightDay: number
  freightUsed: number
  automaticFreightUsed: number
  shipments: Partial<Record<ResourceId, { total: number; automatic: number }>>
  sites: Partial<Record<PlotId, Site>>
  allowGrid: boolean
  cashReserve: number
  rules: Partial<Record<ResourceId, Rule>>
  nextAutomationAt: number
  loan: Loan | null
  interestPaid: number
  recoveries: number
  ledger: Entry[]
  // Units still in the warehouse that may generate actual sales for each operating site.
  origin: Partial<Record<ResourceId, Partial<Record<PlotId, number>>>>
}

export function completedOpeningOrders(progress: Management['openingOrders']) {
  return Object.values(progress).filter(quantity => quantity === tuning.openingOrders.units).length
}

export function createManagement(now: number): Management {
  return {
    extraPlots: 0, openingOrders: {}, landInvestments: [], hubLevel: 0, hubInvestment: 0, freightDay: Math.floor(now / dayMs), freightUsed: 0, automaticFreightUsed: 0, shipments: {}, sites: {}, allowGrid: true, cashReserve: tuning.automation.reserve, rules: {},
    nextAutomationAt: now + automationMs, loan: null, interestPaid: 0, recoveries: 0, ledger: [], origin: {},
  }
}

export function ownedPlots(extra: number) {
  return [...starterPlots, ...expansionPlots.slice(0, extra)]
}

export function hub(level: number) {
  return tuning.freight.hubs[level] ?? tuning.freight.hubs[0]
}

export function capacity(extra: number, hubLevel = 0) {
  return tuning.warehouse.base + tuning.warehouse.perPlot * extra + hub(hubLevel).storage
}

export function landValue(management: Management) {
  return management.landInvestments.reduce((sum, price) => sum + Math.floor(price / 2), 0)
}

export function outstanding(loan: Loan | null) {
  return loan ? loan.principal + loan.interestDue : 0
}
