import { lazy, Suspense } from 'react'
import type { Economy } from '../domain/economy'
import { getBusiness } from '../domain/economy'
import type { PlotId } from '../domain/empire'
import { ownedPlots } from '../domain/management'
import type { MapCelebration } from '../map/terrain'
import { signalLabels } from '../map/siteSignals'
import type { SiteSignals } from '../map/siteSignals'

const EmpireMap = lazy(async () => {
  const { EmpireMap } = await import('../map/EmpireMap')
  return { default: EmpireMap }
})

export function EstateMap({ empire, selected, signals, visible, animate, celebration, onPlot, onPlotList }: {
  empire: Economy; selected: PlotId; signals: SiteSignals; visible: boolean; animate: boolean
  celebration?: MapCelebration; onPlot: (plot: PlotId) => void; onPlotList: () => void
}) {
  return <section className="estate-map-stage" aria-label="Territory map" aria-hidden={!visible || undefined} inert={!visible}>
    <h1 className="sr-only">{empire.name}</h1>
    <Suspense fallback={<p className="map-message" role="status">Loading territory map…</p>}>
      <EmpireMap selected={selected} buildings={empire.buildings} extraPlots={empire.management.extraPlots}
        signals={signals} active={visible} animate={animate} celebration={celebration} onSelect={onPlot} />
    </Suspense>
    <button className="map-plot-picker" type="button" aria-haspopup="dialog" onClick={onPlotList}>
      <span className="estate-icon icon-plots" aria-hidden="true" /> Plots
    </button>
  </section>
}

export function PlotPicker({ empire, selected, signals, onPlot }: {
  empire: Economy; selected: PlotId; signals: SiteSignals; onPlot: (plot: PlotId) => void
}) {
  return <ul className="plot-list estate-plot-list">
    {ownedPlots(empire.management.extraPlots).map(plot => {
      const building = empire.buildings[plot.id]
      const signal = signals[plot.id]
      return <li key={plot.id}>
        <button type="button" aria-pressed={plot.id === selected} onClick={() => onPlot(plot.id)}>
          <span className="plot-row-name">{plot.name}<small>{building ? getBusiness(building.business).name : 'Vacant'}</small></span>
          {signal && <span className={`estate-plot-signal ${signal.mode}`}>{signalLabels[signal.mode]}</span>}
        </button>
      </li>
    })}
  </ul>
}
