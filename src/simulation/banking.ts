import { salvageValue, resourceIds } from '../domain/economy'
import type { Economy } from '../domain/economy'
import { dayMs, loanFeePercent, loanMax, loanMin, loanRatePercent, loanTerms, outstanding, ownedPlots } from '../domain/management'
import type { LoanTerm } from '../domain/management'
import { entry } from './ledger'
import { marketQuote } from './market'

export function openLoan(state: Economy, now: number, amount: number, term: LoanTerm) {
  if (state.management.loan) return 'Repay the existing loan before borrowing again.'
  if (!Number.isSafeInteger(amount) || amount < loanMin || amount > loanMax || !loanTerms.includes(term)) {
    return 'Loans must be between $1,000 and $10,000 with a 3- or 7-day term.'
  }
  if (!Number.isSafeInteger(state.cashCents + amount)) return 'This loan would exceed the cash limit.'
  state.management.loan = {
    principal: amount, duePrincipal: 0, interestDue: 0,
    installment: Math.ceil(amount / term), nextDueAt: now + dayMs, missed: 0,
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
  loan.interestDue += Math.ceil(loan.principal * loanRatePercent / 100)
  loan.duePrincipal = Math.min(loan.principal, loan.duePrincipal + loan.installment)
  loan.nextDueAt += dayMs
  if (payLoan(state, now, false)) loan.missed++
}

export function liquidity(state: Economy, now: number) {
  const buildings = ownedPlots(state.management.extraPlots).reduce((total, { id }) => {
    const building = state.buildings[id]
    return total + (building ? salvageValue(building) : 0)
  }, 0)
  const inventory = resourceIds.reduce((total, id) => total + state.inventory[id] * marketQuote(id, now).sell, 0)
  return state.cashCents + buildings + inventory
}

export function distress(state: Economy, now: number) {
  const loan = state.management.loan
  const available = liquidity(state, now)
  // Land is illiquid. Evaluate cash and assets the player can actually liquidate.
  if (loan && loan.missed > 0 && available < outstanding(loan)) return 'Overdue debt exceeds the value of assets you can sell.'
  if (available < 305_000 && (Object.keys(state.buildings).length === 0 || state.cashCents < 10_000)) {
    return 'Available cash and saleable assets are too low to restart production.'
  }
  return null
}
