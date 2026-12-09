import type { Economy } from '../domain/economy'
import { financialSummary } from '../simulation/actions'
import { money } from './economyText'

export function FinancePanel({ empire, now }: { empire: Economy; now: number }) {
  const { finance } = empire
  const summary = financialSummary(empire, now)
  return (
    <>
      <dl className="stats finance-stats">
        <div><dt>Cash</dt><dd>{money(empire.cashCents)}</dd></div>
        <div><dt>Net worth</dt><dd>{money(summary.netWorth)}</dd></div>
        <div><dt>Sales revenue</dt><dd>{money(finance.revenue)}</dd></div>
        <div><dt>Trading and operating expenses</dt><dd>{money(summary.expenses)}</dd></div>
        <div><dt>Cash-basis operating profit</dt><dd className={summary.profit < 0 ? 'loss' : undefined}>{money(summary.profit)}</dd></div>
      </dl>
      {summary.profit < 0 && <p className="finance-notice">
        Cash-basis operating loss. Sales revenue is below purchases and operating costs. Unsold stock contributes to net worth.
      </p>}
      <div className="finance-layout">
        <section className="panel section-content">
          <h2>Lifetime expenses</h2>
          <dl className="finance-lines">
            <div><dt>Resource purchases</dt><dd>{money(finance.purchases)}</dd></div>
            <div><dt>Wages</dt><dd>{money(finance.wages)}</dd></div>
            <div><dt>Electricity</dt><dd>{money(finance.electricity)}</dd></div>
            <div><dt>Maintenance</dt><dd>{money(finance.maintenance)}</dd></div>
            <div><dt>Construction and upgrades</dt><dd>{money(finance.construction)}</dd></div>
          </dl>
        </section>
        <section className="panel section-content">
          <h2>Valuation and salvage</h2>
          <dl className="finance-lines">
            <div><dt>Building salvage value</dt><dd>{money(summary.assets)}</dd></div>
            <div><dt>Inventory at market sell prices</dt><dd>{money(summary.goods)}</dd></div>
            <div><dt>Recovered by demolition</dt><dd>{money(finance.salvage)}</dd></div>
          </dl>
          <p>Net worth is cash plus building salvage value and inventory. Construction and salvage are separate from operating profit.</p>
        </section>
      </div>
    </>
  )
}
