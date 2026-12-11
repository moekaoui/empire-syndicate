import { getBusiness, businessIds, salvageValue, storedUnits } from '../domain/economy'
import type { Economy } from '../domain/economy'
import { capacity, dayMs, landValue, loanFeePercent, loanMax, loanMin, loanTerms, outstanding } from '../domain/management'
import type { LoanTerm } from '../domain/management'
import { entry } from './ledger'
import { inventoryLiquidation } from './freight'
import { expansionPlots } from '../domain/empire'
import { tuning } from '../domain/tuning'

function buildingCollateral(state: Economy) {
  return Object.values(state.buildings).reduce((sum, building) => sum + salvageValue(building), 0)
}

export function creditLimit(state: Economy) {
  const collateral = buildingCollateral(state) + landValue(state.management) + Math.floor(state.management.hubInvestment / 2)
  return Math.min(loanMax, tuning.bank.baseCredit + Math.floor(collateral * tuning.bank.collateralPercent / 100))
}

export function openLoan(state: Economy, now: number, amount: number, term: LoanTerm) {
  if (state.management.loan) return 'Repay the existing loan before borrowing again.'
  if (!Number.isSafeInteger(amount) || amount < loanMin || amount > creditLimit(state) || !loanTerms.includes(term)) {
    return 'Choose a loan within your credit limit and an offered repayment term.'
  }
  if (!Number.isSafeInteger(state.cashCents + amount)) return 'This loan would exceed the cash limit.'
  state.management.loan = {
    principal: amount, duePrincipal: 0, interestDue: 0,
    installment: Math.ceil(amount / term), nextDueAt: now + dayMs, missed: 0, rateBps: tuning.bank.ratesBps[term],
  }
  const fee = Math.ceil(amount * loanFeePercent / 100)
  state.cashCents += amount - fee
  state.management.interestPaid += fee
  entry(state.management, now, 'loan', amount, 'Bank loan received')
  entry(state.management, now, 'interest', -fee, 'Loan origination fee')
}

export function payLoan(state: Economy, now: number, full: boolean) {
  const loan = state.management.loan
  if (!loan) return 'There is no outstanding loan.'
  const principal = full ? loan.principal : loan.duePrincipal
  const total = principal + loan.interestDue
  if (!total) return 'There is no payment due yet.'
  if (state.cashCents < total) return 'Insufficient cash for this payment.'

  state.cashCents -= total
  if (loan.interestDue > 0) {
    state.management.interestPaid += loan.interestDue
    entry(state.management, now, 'interest', -loan.interestDue, 'Loan interest paid')
  }
  if (principal > 0) entry(state.management, now, 'principal', -principal, 'Loan principal repaid')
  loan.interestDue = 0
  loan.missed = 0
  loan.principal -= principal
  loan.duePrincipal = 0
  if (loan.principal === 0) state.management.loan = null
}

export function loanDue(state: Economy, now: number) {
  const loan = state.management.loan
  if (!loan) return
  loan.interestDue += Math.ceil(loan.principal * loan.rateBps / 10_000)
  loan.duePrincipal = Math.min(loan.principal, loan.duePrincipal + loan.installment)
  loan.nextDueAt += dayMs
  if (payLoan(state, now, false)) loan.missed++
}

/** Settle calendar installments before the competitive production window. */
export function settleElapsedLoan(state: Economy, cutoff: number) {
  let loan = state.management.loan
  while (loan && loan.nextDueAt <= cutoff) {
    loanDue(state, loan.nextDueAt)
    loan = state.management.loan
    if (loan && loan.missed > 0 && loan.nextDueAt <= cutoff) {
      // Cash cannot rise in this omitted production window. Every later
      // installment also misses, and unpaid interest does not compound.
      const missed = Math.floor((cutoff - loan.nextDueAt) / dayMs) + 1
      loan.interestDue += missed * Math.ceil(loan.principal * loan.rateBps / 10_000)
      loan.duePrincipal = Math.min(loan.principal, loan.duePrincipal + missed * loan.installment)
      loan.missed += missed
      loan.nextDueAt += missed * dayMs
    }
  }
}

export function liquidity(state: Economy, now: number) {
  const { management } = state
  let releasable = 0
  for (let i = management.extraPlots - 1; i >= 0; i--) {
    const plot = expansionPlots[i]
    if (!plot || state.buildings[plot.id] || storedUnits(state.inventory) > capacity(i, management.hubLevel)) break
    releasable += Math.floor((management.landInvestments[i] ?? 0) / 2)
  }
  return state.cashCents + buildingCollateral(state) + inventoryLiquidation(state, now) + releasable
}

export function distress(state: Economy, now: number) {
  const loan = state.management.loan
  const available = liquidity(state, now)
  // Only immediately releasable parcels count toward recovery liquidity.
  if (loan && loan.missed > 0 && available < outstanding(loan)) return 'Overdue debt exceeds the value of assets you can sell.'
  const restartCost = Math.min(...businessIds.map(id => getBusiness(id).cost)) + tuning.bank.restartReserve
  if (available < restartCost && (Object.keys(state.buildings).length === 0 || state.cashCents < 10_000)) {
    return 'Available cash and saleable assets are too low to restart production.'
  }
  return null
}
