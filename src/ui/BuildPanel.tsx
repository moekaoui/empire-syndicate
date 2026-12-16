import { useState } from 'react'
import { businessIds, getBusiness } from '../domain/economy'
import type { Economy } from '../domain/economy'
import { expansionPlots } from '../domain/empire'
import type { PlotId } from '../domain/empire'
import { createSite, hub } from '../domain/management'
import { tuning } from '../domain/tuning'
import { inspectSite } from '../simulation/site'
import { money, recipeText } from './economyText'
import { ResourceIcon } from './ResourceHud'
import type { Dispatch } from './SiteManagement'

export function ConstructionCatalogue({ empire, plot, now, dispatch }: {
  empire: Economy; plot: PlotId; now: number; dispatch: Dispatch
}) {
  return <div className="construction-catalogue" aria-label="Industry catalogue">
    {businessIds.map(id => {
      const business = getBusiness(id)
      const { plan, margin } = inspectSite(empire, { business: id, level: 1, paused: false, nextCycleAt: now }, createSite(), now)
      const shortfall = Math.max(0, business.cost - empire.cashCents)
      return <article className="construction-option" key={id}>
        <ResourceIcon resource={business.output.resource} />
        <div className="construction-option-copy">
          <h3>{business.name}</h3>
          <p>{recipeText(id)}{plan.power > 0 && ` · ${plan.power} electricity per cycle`}</p>
          <p className={margin < 0 ? 'cost-note' : 'ready-status'}>
            Projected margin {money(margin)} / cycle
          </p>
          {shortfall > 0 && <p className="cost-note">Short {money(shortfall)}</p>}
        </div>
        <button type="button" className="outline" disabled={shortfall > 0 || Boolean(empire.buildings[plot])}
          aria-label={`Build ${business.name} · ${money(business.cost)}`}
          onClick={() => void dispatch({ kind: 'construct', plot, business: id }, `${business.name} constructed.`)}>
          {money(business.cost)}
        </button>
      </article>
    })}
  </div>
}

export function TerritoryInvestments({ empire, dispatch }: { empire: Economy; dispatch: Dispatch }) {
  const [confirmLandSale, setConfirmLandSale] = useState(false)
  const lastLand = expansionPlots[empire.management.extraPlots - 1]
  const resale = Math.floor((empire.management.landInvestments.at(-1) ?? 0) / 2)
  const nextLand = expansionPlots[empire.management.extraPlots]
  const hubLevel = empire.management.hubLevel
  const nextHub = hubLevel + 1 < tuning.freight.hubs.length ? hub(hubLevel + 1) : undefined
  return (
    <section aria-label="Territory and logistics">
      <section className="panel section-content build-site" aria-label="Territory expansion">
        <div><h2>Territory expansion</h2><p>{nextLand ? `${nextLand.name} adds one buildable plot and 100 warehouse units.` : 'All expansion plots are owned.'}</p></div>
        {nextLand && <button className="primary" type="button" disabled={empire.cashCents < nextLand.price}
          onClick={() => void dispatch({ kind: 'land', plot: nextLand.id }, `${nextLand.name} purchased.`)}>
          Buy {nextLand.name} · {money(nextLand.price)}
        </button>}
      </section>
      {lastLand && !empire.buildings[lastLand.id] && <section className="panel section-content build-site" aria-label="Release land">
        <p>Sell the last vacant expansion, {lastLand.name}, for {money(resale)}. Warehouse capacity falls by {tuning.warehouse.perPlot} units.</p>
        {confirmLandSale ? <div className="plot-actions">
          <button className="danger" type="button" onClick={() => void dispatch(
            { kind: 'release-land', plot: lastLand.id }, `${lastLand.name} sold.`,
          ).then(ok => { if (ok) setConfirmLandSale(false) })}>Confirm land sale</button>
          <button className="outline" type="button" onClick={() => setConfirmLandSale(false)}>Cancel</button>
        </div> : <button className="outline" type="button" onClick={() => setConfirmLandSale(true)}>Sell {lastLand.name}</button>}
      </section>}
      <section className="panel section-content build-site" aria-label="Logistics investments">
        <div><h2>Logistics hub · Tier {hubLevel}</h2>
          <p>{money(hub(hubLevel).routeValue)} per-resource daily freight · {money(hub(hubLevel).networkValue)} total across the estate.</p>
          {nextHub && <p>Next tier adds {nextHub.storage - hub(hubLevel).storage} warehouse units and
            {' '}{money(nextHub.networkValue - hub(hubLevel).networkValue)} in total daily freight.</p>}
        </div>
        {nextHub && <button className="primary" type="button" disabled={empire.cashCents < nextHub.cost}
          onClick={() => void dispatch({ kind: 'hub', level: hubLevel + 1 }, 'Logistics hub expanded.')}>
          Expand logistics · {money(nextHub.cost)}
        </button>}
      </section>
    </section>
  )
}
