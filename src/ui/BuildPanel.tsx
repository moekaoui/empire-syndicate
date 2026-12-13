import { useState } from 'react'
import { businessIds, getBusiness } from '../domain/economy'
import type { Economy } from '../domain/economy'
import { expansionPlots, plots } from '../domain/empire'
import type { Action } from '../simulation/actions'
import { hub } from '../domain/management'
import { tuning } from '../domain/tuning'
import { money, recipeText } from './economyText'

export function BuildPanel({ empire, dispatch, showEmpire }: {
  empire: Economy
  dispatch: (action: Action, success?: string) => Promise<boolean>
  showEmpire: () => void
}) {
  const [confirmLandSale, setConfirmLandSale] = useState(false)
  const selected = plots.find(plot => plot.id === empire.selectedPlotId)
  const lastLand = expansionPlots[empire.management.extraPlots - 1]
  const resale = Math.floor((empire.management.landInvestments.at(-1) ?? 0) / 2)
  const nextLand = expansionPlots[empire.management.extraPlots]
  const hubLevel = empire.management.hubLevel
  const nextHub = hubLevel + 1 < tuning.freight.hubs.length ? hub(hubLevel + 1) : undefined
  const occupied = empire.buildings[empire.selectedPlotId] !== undefined
  return (
    <section aria-label="Construction">
      <div className="panel section-content build-site">
        <div><h2>{selected?.name}</h2><p>{occupied ? 'Occupied plot' : 'Vacant plot available for construction'}</p></div>
        <button className="outline" type="button" onClick={showEmpire}>Choose a plot</button>
      </div>
      <div className="catalog-heading"><h2>Industry catalogue</h2><span>8 industries</span></div>
      <div className="business-grid">
        {businessIds.map(id => {
          const business = getBusiness(id)
          const power = Math.ceil(business.powerHundredths / 100)
          const affordable = empire.cashCents >= business.cost
          return (
            <article className="panel section-content business-card" key={id}>
              <div className="business-card-head">
                <span aria-hidden="true" className="industry-glyph" style={{ color: `#${business.color.toString(16).padStart(6, '0')}` }}>
                  {{ logging: '▲', sawmill: '╱', ironMine: '◇', coalMine: '⬡', steelMill: '▥',
                    farm: '✳', foodPlant: '▤', powerPlant: 'ϟ' }[id]}
                </span><h2>{business.name}</h2>
              </div>
              <p>{recipeText(id)}</p>
              <p>{money(business.operating.wages + business.operating.maintenance)} in wages and maintenance per cycle{power > 0 && ` + ${power} electricity`}</p>
              <button type="button" className="primary" disabled={occupied || !affordable}
                onClick={() => void dispatch({ kind: 'construct', plot: empire.selectedPlotId, business: id },
                  `${business.name} constructed.`).then(ok => { if (ok) showEmpire() })}>
                Build {business.name} · {money(business.cost)}
              </button>
              {!occupied && !affordable && <p className="cost-note">Short {money(business.cost - empire.cashCents)}</p>}
            </article>
          )
        })}
      </div>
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
