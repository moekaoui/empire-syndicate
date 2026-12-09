import type { Economy } from '../domain/economy'
import { financialSummary } from '../simulation/actions'
import { money } from './economyText'
import { BankPanel } from './BankPanel'
import type { Dispatch } from './SiteManagement'

export function FinancePanel({ empire, now, dispatch }: { empire: Economy; now: number; dispatch: Dispatch }) {
  const { finance } = empire
  const summary = financialSummary(empire, now)
  return (
    <>
      <dl className="stats finance-stats">
        <div><dt>Cash</dt><dd>{money(empire.cashCents)}</dd></div>
        <div><dt>Net worth</dt><dd>{money(summary.netWorth)}</dd></div>
        <div><dt>Sales revenue</dt><dd>{money(finance.revenue)}</dd></div>
        <div><dt>Trading and operating expenses</dt><dd>{money(summary.expenses)}</dd></div>
        <div><dt>Outstanding debt</dt><dd>{money(summary.debt)}</dd></div>
        <div><dt>Cash-basis operating profit</dt><dd className={summary.profit < 0 ? 'loss' : undefined}>{money(summary.profit)}</dd></div>
      </dl>
      {summary.profit < 0 && <p className="finance-notice">
        Cash-basis operating loss. Sales revenue is below purchases, freight, and operating costs. Unsold stock contributes to net worth.
      </p>}
      <div className="finance-layout">
        <section className="panel section-content">
          <h2>Current estate expenses</h2>
          <dl className="finance-lines">
            <div><dt>Freight and handling</dt><dd>{money(finance.freight)}</dd></div>
            <div><dt>Resource purchases</dt><dd>{money(finance.purchases)}</dd></div>
            <div><dt>Wages</dt><dd>{money(finance.wages)}</dd></div>
            <div><dt>Electricity</dt><dd>{money(finance.electricity)}</dd></div>
            <div><dt>Maintenance</dt><dd>{money(finance.maintenance)}</dd></div>
            <div><dt>Loan interest and fees</dt><dd>{money(empire.management.interestPaid)}</dd></div>
            <div><dt>Land, construction, and upgrades</dt><dd>{money(finance.construction)}</dd></div>
          </dl>
        </section>
        <section className="panel section-content">
          <h2>Valuation and salvage</h2>
          <dl className="finance-lines">
            <div><dt>Buildings, land, and logistics</dt><dd>{money(summary.assets)}</dd></div>
            <div><dt>Inventory after estimated freight</dt><dd>{money(summary.goods)}</dd></div>
            <div><dt>Recovered by demolition</dt><dd>{money(finance.salvage)}</dd></div>
          </dl>
          <p>Net worth is cash plus resale value of buildings, land and logistics, plus net inventory value, less debt. Construction and salvage are separate from operating profit.</p>
        </section>
      </div>
      <div className="finance-layout policy-layout">
        <BankPanel empire={empire} now={now} dispatch={dispatch} />
        <section className="panel section-content ledger">
          <h2>Transaction history</h2>
          <p>Latest 120 entries. Operating costs, freight, and trades with the same description are grouped by hour.</p>
          {empire.management.ledger.length === 0 && <p>Your transactions will appear here.</p>}
          <ol>
            {[...empire.management.ledger].reverse().map((row, index) => (
              <li key={`${row.at}-${index}`}>
                <span>{row.description}<small>{new Date(row.at).toLocaleString()}</small></span>
                <strong className={row.amount < 0 ? 'loss' : 'ready-status'}>{money(row.amount)}</strong>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  )
}
