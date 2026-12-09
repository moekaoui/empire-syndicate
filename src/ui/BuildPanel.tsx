import { businessIds, getBusiness } from '../domain/economy'
import type { Economy } from '../domain/economy'
import { expansionPlots, plots } from '../domain/empire'
import type { Action } from '../simulation/actions'
import { money, recipeText } from './economyText'

export function BuildPanel({ empire, dispatch, showEmpire }: {
  empire: Economy
  dispatch: (action: Action, success?: string) => Promise<boolean>
  showEmpire: () => void
}) {
  const selected = plots.find(plot => plot.id === empire.selectedPlotId)
  const nextLand = expansionPlots[empire.management.extraPlots]
  const occupied = empire.buildings[empire.selectedPlotId] !== undefined
  return (
    <section aria-label="Construction">
      <div className="panel section-content build-site">
        <div><h2>{selected?.name}</h2><p>{occupied ? 'Occupied plot' : 'Vacant plot available for construction'}</p></div>
        <button className="outline" type="button" onClick={showEmpire}>Choose a plot</button>
      </div>
      <section className="panel section-content build-site" aria-label="Territory expansion">
        <div><h2>Territory expansion</h2><p>{nextLand ? `${nextLand.name} adds one buildable plot and 100 warehouse units.` : 'All expansion plots are owned.'}</p></div>
        {nextLand && <button className="primary" type="button" disabled={empire.cashCents < nextLand.price}
          onClick={() => void dispatch({ kind: 'land', plot: nextLand.id }, `${nextLand.name} purchased.`)}>
          Buy {nextLand.name} · {money(nextLand.price)}
        </button>}
      </section>
      <div className="business-grid">
        {businessIds.map(id => {
          const business = getBusiness(id)
          const power = Math.ceil(business.powerHundredths / 100)
          const affordable = empire.cashCents >= business.cost
          return (
            <article className="panel section-content business-card" key={id}>
              <h2>{business.name}</h2>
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
    </section>
  )
}
