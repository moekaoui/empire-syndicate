import { useState } from 'react'
import type { Economy } from '../domain/economy'
import { loanFeePercent, loanMin, loanTerms, outstanding, recoveryCash } from '../domain/management'
import type { LoanTerm } from '../domain/management'
import { creditLimit, distress } from '../simulation/banking'
import { money } from './economyText'
import { tuning } from '../domain/tuning'
import type { Dispatch } from './SiteManagement'

export function BankPanel({ empire, now, dispatch }: { empire: Economy; now: number; dispatch: Dispatch }) {
  const [confirming, setConfirming] = useState(false)
  const loan = empire.management.loan
  const warning = distress(empire, now)
  const credit = creditLimit(empire)

  return (
    <section className="panel section-content">
      <h2>Bank and recovery</h2>
      {loan ? <>
        <dl className="finance-lines">
          <div><dt>Outstanding principal</dt><dd>{money(loan.principal)}</dd></div>
          <div><dt>Daily interest rate</dt><dd>{loan.rateBps / 100}%</dd></div>
          <div><dt>Interest currently due</dt><dd>{money(loan.interestDue)}</dd></div>
          <div><dt>Overdue principal</dt><dd>{money(loan.duePrincipal)}</dd></div>
          <div><dt>Daily principal installment</dt><dd>{money(Math.min(loan.principal, loan.installment))}</dd></div>
          <div><dt>Next payment</dt><dd>{new Date(loan.nextDueAt).toLocaleString()}</dd></div>
        </dl>
        {loan.missed > 0 && <p className="cost-note">{loan.missed} missed payments. Sell goods or assets to fund repayment.</p>}
        <div className="trade-actions">
          <button className="outline" type="button"
            disabled={!loan.duePrincipal || empire.cashCents < loan.duePrincipal + loan.interestDue}
            onClick={() => void dispatch({ kind: 'repay', full: false }, 'Overdue installment paid.')}>Pay amount due</button>
          <button className="primary" type="button" disabled={empire.cashCents < outstanding(loan)}
            onClick={() => void dispatch({ kind: 'repay', full: true }, 'Loan repaid in full.')}>Pay off · {money(outstanding(loan))}</button>
        </div>
      </> : <form className="management-form" onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        void dispatch({ kind: 'borrow', amount: Math.round(Number(form.get('amount')) * 100),
          term: Number(form.get('term')) as LoanTerm }, 'Loan deposited.')
      }}>
        <label>Loan amount ($)<input name="amount" type="number" min={loanMin / 100} max={Math.floor(credit / 100)} step="1" defaultValue="5000" required /></label>
        <label>Repayment term<select name="term" defaultValue={7}>
          {loanTerms.map(term => <option key={term} value={term}>{term} days · {tuning.bank.ratesBps[term] / 100}% daily</option>)}
        </select></label>
        <button className="primary" type="submit">Take out loan</button>
      </form>}
      <p>Loans have a {loanFeePercent}% origination fee. Available credit is {money(credit)} based on invested assets. Interest depends on the term. The bank automatically collects the installment and interest when cash is available.</p>
      {warning && <div className="recovery-panel">
        <strong>Financial distress</strong>
        <p>{warning}</p>
        {confirming ? <>
          <p>Liquidate buildings, land, and inventory, discharge the loan, and restart with {money(recoveryCash)} and five vacant plots?</p>
          <div className="plot-actions">
            <button className="danger" type="button" onClick={() => void dispatch(
              { kind: 'recover' }, 'Estate restarted. The bank discharged the outstanding loan.',
            ).then(ok => { if (ok) setConfirming(false) })}>Confirm bankruptcy</button>
            <button className="outline" type="button" onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        </> : <button className="danger" type="button" onClick={() => setConfirming(true)}>Start bankruptcy recovery</button>}
      </div>}
    </section>
  )
}
