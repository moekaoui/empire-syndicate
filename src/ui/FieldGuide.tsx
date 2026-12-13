import type { Economy } from '../domain/economy'
import { OpeningOrders } from './OpeningOrders'

export function FieldGuide({ empire, openBuild, openMarket, dismiss, competitive }: {
  empire: Economy; openBuild: () => void; openMarket: () => void; dismiss: () => void; competitive: boolean
}) {
  const sites = Object.values(empire.buildings)
  const produced = Object.values(empire.management.sites).some(site => site.stats.completed > 0)
  const sold = empire.finance.revenue > 0
  const reinvested = sites.length > 1 || sites.some(site => site.level > 1) || empire.management.extraPlots > 0
  const steps = [
    { id: 'build', done: sites.length > 0, title: 'Build your first site',
      detail: 'A logging camp or farm uses electricity but needs no material inputs.', action: 'View construction', run: openBuild },
    { id: 'produce', done: produced || sold, title: 'Complete a production cycle',
      detail: 'Keep power and operating cash available. A standard cycle takes 90 seconds.' },
    { id: 'sell', done: sold, title: 'Sell your first shipment',
      detail: 'Sell produced stock in Market to turn inventory into cash.', action: 'Open Market', run: openMarket },
    { id: 'reinvest', done: reinvested, title: 'Reinvest your earnings',
      detail: 'Keep cash for payroll before adding a second site or upgrading an existing one.', action: 'View construction', run: openBuild },
  ]
  const current = steps.find(step => !step.done)
  return <details className="panel field-guide">
    <summary><span>Field guide</span><small>{current?.title ?? 'Opening objectives complete'}</small></summary>
    <div className="guide-body">
      <ol>{steps.map(step => <li key={step.id} className={step.done ? 'guide-done' : undefined}
        aria-current={step.id === current?.id ? 'step' : undefined}>
        <strong>{step.title}</strong><small>{step.detail}</small>
      </li>)}</ol>
      {current?.run && <button className="outline" type="button" onClick={current.run}>{current.action}</button>}
      <OpeningOrders orders={empire.management.openingOrders} />
      <p>New sites spend wages and electricity before their output earns revenue. Keep a cash reserve before borrowing or expanding.</p>
      {competitive && <p>Competitive estates share NPC quotes and settle on the server. Production catches up for at most 24 hours. Loans keep their calendar schedule.</p>}
      <button className="quiet-button" type="button" onClick={dismiss}>Hide field guide</button>
    </div>
  </details>
}
