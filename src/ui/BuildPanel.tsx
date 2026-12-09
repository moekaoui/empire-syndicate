import { businessIds, getBusiness, totalOperatingCost } from '../domain/economy'
import type { Economy } from '../domain/economy'
import { plots } from '../domain/empire'
import type { Action } from '../simulation/actions'
import { money, recipeText } from './economyText'

export function BuildPanel({ empire, dispatch, showEmpire }: {
  empire: Economy
  dispatch: (action: Action, success?: string) => Promise<boolean>
  showEmpire: () => void
}) {
  const selected = plots.find(plot => plot.id === empire.selectedPlotId)
  const occupied = empire.buildings[empire.selectedPlotId] !== undefined
  return (
    <section aria-label="Construction">
      <div className="panel section-content build-site">
        <div><h2>{selected?.name}</h2><p>{occupied ? 'Occupied plot' : 'Vacant plot available for construction'}</p></div>
        <button className="outline" type="button" onClick={showEmpire}>Choose a plot</button>
      </div>
      <div className="business-grid">
        {businessIds.map(id => {
          const business = getBusiness(id)
          const affordable = empire.cashCents >= business.cost
          return (
            <article className="panel section-content business-card" key={id}>
              <h2>{business.name}</h2>
              <p>{recipeText(id)}</p>
              <p>{money(totalOperatingCost(business.operating))} in operating costs per 30-second cycle</p>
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
