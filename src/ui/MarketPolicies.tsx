import type { Economy, ResourceId } from '../domain/economy'
import { resources } from '../domain/economy'
import { capacity, dayMs, defaultRule } from '../domain/management'
import { money } from './economyText'
import type { Dispatch } from './SiteManagement'

export function MarketPolicies({ empire, now, resource, dispatch }: {
  empire: Economy; now: number; resource: ResourceId; dispatch: Dispatch
}) {
  const management = empire.management
  const savedRule = management.rules[resource]
  const rule = savedRule ?? defaultRule
  const spent = savedRule?.day === Math.floor(now / dayMs) ? savedRule.spent : 0
  const available = capacity(management.extraPlots, management.hubLevel)

  return (
    <div className="policy-layout">
      <section className="panel section-content">
        <h2>Utilities and cash reserve</h2>
        <form className="management-form" onSubmit={event => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          void dispatch({ kind: 'policies', allowGrid: form.has('grid'),
            cashReserve: Math.round(Number(form.get('reserve')) * 100) }, 'Utilities and reserve saved.')
        }}>
          <label className="check-label"><input name="grid" type="checkbox" defaultChecked={management.allowGrid} /> Buy NPC electricity when internal stock runs short</label>
          <label>Cash reserved from automatic resource buys ($)<input name="reserve" type="number" min="0" step=".01" required defaultValue={management.cashReserve / 100} /></label>
          <button className="outline" type="submit">Save utility policy</button>
        </form>
        <p>Businesses use warehouse electricity first. A power plant converts coal into electricity. Grid backup pays the current NPC buy quote.</p>
      </section>
      <section className="panel section-content">
        <h2>Automatic trading</h2>
        <form className="management-form" key={resource} onSubmit={event => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          void dispatch({ kind: 'rule', resource, rule: {
            buyEnabled: form.has('buy'), sellEnabled: form.has('sell'),
            buyBelow: Number(form.get('target')), sellAbove: Number(form.get('keep')),
            dailyLimit: Math.round(Number(form.get('budget')) * 100),
          } }, `Trading rule saved for ${resources[resource].name.toLowerCase()}.`)
        }}>
          <p>{resources[resource].name} · Spent {money(spent)} today</p>
          <label className="check-label"><input name="buy" type="checkbox" defaultChecked={rule.buyEnabled} /> Automatically buy</label>
          <label>Restock to units<input name="target" type="number" min="0" max={available} step="1" required defaultValue={rule.buyBelow} /></label>
          <label>Daily spending limit ($)<input name="budget" type="number" min="0" step=".01" required defaultValue={rule.dailyLimit / 100} /></label>
          <label className="check-label"><input name="sell" type="checkbox" defaultChecked={rule.sellEnabled} /> Automatically sell</label>
          <label>Keep units before selling<input name="keep" type="number" min="0" max={available} step="1" required defaultValue={rule.sellAbove} /></label>
          <button className="outline" type="submit">Save automatic trading rule</button>
        </form>
        <p>Rules run every five minutes. Sell rules use standard freight first. Sites hold surplus production once automatic freight is used and the stock you chose to keep is full. Restocks respect their budgets and warehouse space.</p>
      </section>
    </div>
  )
}
