import type { VisitReport } from '../domain/briefing'
import { resources } from '../domain/economy'
import type { Economy } from '../domain/economy'
import { briefingDetails } from '../simulation/briefing'
import { money } from './economyText'

const when = (at: number) => new Date(at).toLocaleString()

export function ExecutiveBriefing({ empire, report, now, market }: {
  empire: Economy; report?: VisitReport; now: number; market: () => void
}) {
  const detail = briefingDetails(empire, now)
  const warningCount = detail.shortages.length + detail.conditions.length + detail.warnings.length
  return <details className="panel executive-brief">
    <summary><strong>CEO briefing</strong><small>{warningCount ? `${warningCount} operational notices` : 'Estate and market overview'}</small></summary>
    <div className="brief-body">
      {report && report.earnings !== null && report.expenses !== null ? <>
        <p>From {when(report.since)} through {when(report.at)}.</p>
        <dl className="stats brief-totals">
          <div><dt>Earnings</dt><dd>{money(report.earnings)}</dd></div>
          <div><dt>Expenses</dt><dd>{money(report.expenses)}</dd></div>
        </dl>
        <p>Includes sales, opening orders, salvage, investment, and operating cash flows. Loan proceeds and principal payments are tracked separately.</p>
      </> : <p>Comparable cash-flow totals will be available after a later visit. Current conditions are shown below.</p>}
      <section>
        <h2>Operations and inventory</h2>
        {!warningCount && <p>No shortages, wear alerts or paused sites in the current estate.</p>}
        {warningCount > 0 && <ul>
          {detail.shortages.map(row => <li key={`shortage:${row.plot}`}>{row.plot} needs {row.shortage}.</li>)}
          {detail.conditions.map(row => <li key={`condition:${row.plot}`}>{row.plot} equipment is at {row.condition}%.
            {' '}{row.autoRepair ? 'Automatic servicing enabled.' : 'Arrange a manual repair.'}</li>)}
          {detail.warnings.map(row => <li key={`warning:${row.plot}`}>{row.plot} · {row.text}
            {row.cents !== undefined && ` Short ${money(row.cents)}.`}</li>)}
        </ul>}
      </section>
      <section>
        <h2>Loan schedule</h2>
        {detail.nextPayment ? <p>{money(detail.nextPayment.cents)} due at {when(detail.nextPayment.at)}.
          {detail.nextPayment.overdue > 0 && ` Includes ${money(detail.nextPayment.overdue)} already overdue.`}</p> : <p>No outstanding loan.</p>}
      </section>
      <section>
        <h2>Market opportunities</h2>
        {detail.freightSurcharge > 0 && <p>Freight fees are temporarily {detail.freightSurcharge}% higher. Check shipment proceeds before selling.</p>}
        {!detail.opportunities.length ? <p>No current event improves the quote for your stock or operating inputs.</p> :
          <ul>{detail.opportunities.map(item => <li key={item.resource}>{resources[item.resource].name} ·
            {' '}{item.kind === 'sale' ? `Bid lifted ${item.change}% with ${item.quantity} units in stock. Check freight before selling.`
              : `Purchase price reduced ${-item.change}% for an operating input.`}</li>)}</ul>}
        {detail.opportunities.length > 0 && <button className="outline" type="button" onClick={market}>Review market quotes</button>}
      </section>
      {report?.rank && <section>
        <h2>Net worth ranking</h2>
        <p>{report.rank.latest === report.rank.previous ? 'Position unchanged.' :
          `${report.rank.latest < report.rank.previous ? 'Up' : 'Down'} ${Math.abs(report.rank.latest - report.rank.previous)} in the standings.`}</p>
        <p>Position {report.rank.latest} at {when(report.rank.latestAt)}, compared with position {report.rank.previous} at {when(report.rank.previousAt)}.</p>
      </section>}
    </div>
  </details>
}
