import { expansionPlots, starterPlots } from './empire'
import type { PlotId } from './empire'
import type { ResourceId } from './economy'

export const dayMs = 86_400_000
export const automationMs = 300_000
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

export const loanTerms = [3, 7] as const
export type LoanTerm = (typeof loanTerms)[number]
export const loanRatePercent = 1
export const loanFeePercent = 2
export const loanMin = 100_000
export const loanMax = 1_000_000
export const recoveryCash = 800_000

export interface Loan {
  principal: number
  duePrincipal: number
  interestDue: number
  installment: number
  nextDueAt: number
  missed: number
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

export const defaultRule: TradeRule = { buyBelow: 30, sellAbove: 60, dailyLimit: 100_000, buyEnabled: false, sellEnabled: false }

export const entryKinds = ['trade', 'operations', 'repair', 'capital', 'loan', 'principal', 'interest', 'recovery'] as const
export type EntryKind = (typeof entryKinds)[number]
export interface Entry {
  at: number
  kind: EntryKind
  amount: number
  description: string
}

export interface Management {
  extraPlots: number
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

export function createManagement(now: number): Management {
  return {
    extraPlots: 0, sites: {}, allowGrid: true, cashReserve: 100_000, rules: {},
    nextAutomationAt: now + automationMs, loan: null, interestPaid: 0, recoveries: 0, ledger: [], origin: {},
  }
}

export function ownedPlots(extra: number) {
  return [...starterPlots, ...expansionPlots.slice(0, extra)]
}

export function capacity(extra: number) {
  return 500 + 100 * extra
}

export function landValue(extra: number) {
  return expansionPlots.slice(0, extra).reduce((sum, plot) => sum + Math.floor(plot.price / 2), 0)
}

export function outstanding(loan: Loan | null) {
  return loan ? loan.principal + loan.interestDue : 0
}
