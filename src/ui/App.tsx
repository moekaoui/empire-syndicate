import { lazy, Suspense, useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { useEmpire } from '../application/useEmpire'
import { getBusiness, storedUnits } from '../domain/economy'
import { maxEmpireNameLength } from '../domain/empire'
import type { PlotId } from '../domain/empire'
import type { SaveStatus } from '../persistence/localSave'
import { financialSummary } from '../simulation/actions'
import { capacity, ownedPlots } from '../domain/management'
import { BuildPanel } from './BuildPanel'
import { FinancePanel } from './FinancePanel'
import { OpeningOrders } from './OpeningOrders'
import { MarketPanel } from './MarketPanel'
import { PlotDetails } from './PlotDetails'
import { money } from './economyText'

const EmpireMap = lazy(async () => {
  const { EmpireMap } = await import('../map/EmpireMap')
  return { default: EmpireMap }
})

const sections = [
  { name: 'Empire', icon: '▦' },
  { name: 'Market', icon: '⇄' },
  { name: 'Build', icon: '◇' },
  { name: 'Finance', icon: '≋' },
  { name: 'Ranks', icon: '♜' },
] as const

type Section = (typeof sections)[number]['name']

const saveLabels: Record<SaveStatus, string> = {
  new: 'New local empire',
  saved: 'Saved on this device',
  corrupt: 'Unreadable save preserved. Changes are temporary.',
  unsupported: 'Unsupported save version preserved. Changes are temporary.',
  unavailable: 'Storage unavailable. Changes may be lost on reload.',
}

export function App() {
  return <Game model={useEmpire()} />
}

type GameModel = Pick<ReturnType<typeof useEmpire>,
  'empire' | 'status' | 'now' | 'dispatch' | 'feedback' | 'offline' | 'dismissOffline'>

export function Game({ model, competitive }: {
  model: GameModel
  competitive?: { netWorth: number; online: boolean; notice: ReactNode; ranks: ReactNode; marketNow: number }
}) {
  const { empire, status, now, dispatch, feedback, offline, dismissOffline } = model
  const [section, setSection] = useState<Section>('Empire')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const plots = ownedPlots(empire.management.extraPlots)
  const storageCapacity = capacity(empire.management.extraPlots, empire.management.hubLevel)
  const selectPlot = useCallback((plot: PlotId) => { void dispatch({ kind: 'select', plot }) }, [dispatch])

  function navigate(next: Section) {
    setSection(next)
    window.scrollTo(0, 0)
  }

  return (
    <>
      <header className="topbar">
        <div className="brand"><span className="brand-icon" aria-hidden="true">▥</span> Empire <strong>Syndicate</strong></div>
        <div className="mode-switch"><span className="local"><span aria-hidden="true" /> {competitive ? 'Competitive' : 'Local game'}</span>
          <a className="mode-link" href="/?mode=online">{competitive ? 'World lobby' : 'Online mode'}</a></div>
      </header>

      <nav className="navigation" aria-label="Game sections">
        {sections.map(item => (
          <button key={item.name} type="button" aria-current={section === item.name ? 'page' : undefined}
            onClick={() => navigate(item.name)}>
            <span aria-hidden="true">{item.icon}</span>{item.name}
          </button>
        ))}
      </nav>

      <main>
        {competitive?.notice}
        <div className="page-heading">
          <div>
            <p className="eyebrow">OPERATIONS / {section.toUpperCase()}</p>
            <h1>{section === 'Empire' ? empire.name : section}</h1>
          </div>
          {section === 'Empire' && !editing && <button className="outline" type="button" onClick={() => {
            setDraft(empire.name)
            setEditing(true)
          }}>Rename empire</button>}
        </div>
        {section === 'Empire' && editing && (
          <form className="rename" onSubmit={event => {
            event.preventDefault()
            void dispatch({ kind: 'rename', name: draft }, 'Empire renamed.').then(ok => { if (ok) setEditing(false) })
          }}>
            <label htmlFor="empire-name">Empire name</label>
            <div className="rename-row">
              <input id="empire-name" value={draft} onChange={event => setDraft(event.target.value)}
                maxLength={maxEmpireNameLength} required />
              <button className="primary" type="submit">Save</button>
              <button className="outline" type="button" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </form>
        )}

        {offline && (
          <div className="offline-notice panel">
            <p><strong>Offline production</strong> · {offline.produced} completed and {offline.skipped} blocked cycles.
              {offline.capped && ' Production was limited to the latest 24 hours.'}</p>
            <button className="outline" type="button" onClick={dismissOffline}>Dismiss</button>
          </div>
        )}

        {section === 'Empire' && <>
          {competitive && <p className="panel cost-note competitive-debt">Offline production is capped at 24 hours. Loan installments and interest continue on calendar days while you are away.</p>}
          <details className="panel onboarding">
            <summary>Getting started</summary>
            <ol>
              <li>Build a logging camp or farm. These can produce without material inputs.</li>
              <li>Open Market to sell output and free warehouse space. Use the electricity stock or leave NPC grid backup enabled.</li>
              <li>Open your business's workforce controls to tune costs. Set market rules and automatic repairs before extended operation.</li>
            </ol>
            <OpeningOrders orders={empire.management.openingOrders} />
          </details>
          <dl className="stats empire-stats">
            <div><dt>Cash balance</dt><dd>{money(empire.cashCents)}</dd></div>
            <div><dt>Net worth</dt><dd>{money(competitive?.netWorth ?? financialSummary(empire, now).netWorth)}</dd></div>
            <div><dt>Warehouse</dt><dd>{storedUnits(empire.inventory)} <small>/ {storageCapacity} units</small></dd></div>
          </dl>

          <div className="dashboard">
            <section className="panel map-panel" aria-labelledby="territory-title">
              <div className="panel-head">
                <h2 id="territory-title">Territory map</h2>
                <span>Drag to pan</span>
              </div>
              <Suspense fallback={<div className="map"><p className="map-message" role="status">Loading territory map…</p></div>}>
                <EmpireMap selected={empire.selectedPlotId} buildings={empire.buildings} extraPlots={empire.management.extraPlots}
                  onSelect={selectPlot} />
              </Suspense>
              <div className="map-footer"><span className="legend-key" /> Selected plot</div>
            </section>
            <section className="panel plots-panel" aria-labelledby="plots-title">
              <div className="panel-head"><h2 id="plots-title">Your plots</h2><span>{plots.length} total</span></div>
              <ul className="plot-list">
                {plots.map((plot, index) => {
                  const building = empire.buildings[plot.id]
                  return (
                    <li key={plot.id}>
                      <button type="button" aria-pressed={plot.id === empire.selectedPlotId}
                        onClick={() => selectPlot(plot.id)}>
                        <span className="plot-number">{String(index + 1).padStart(2, '0')}</span>
                        <span>{plot.name}<small>{building ? getBusiness(building.business).name : 'Vacant'}</small></span>
                        <span className="plot-arrow" aria-hidden="true">›</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <PlotDetails key={empire.selectedPlotId} empire={empire} now={now} dispatch={dispatch}
                showBuild={() => navigate('Build')} showMarket={() => navigate('Market')} />
            </section>
          </div>
        </>}
        {section === 'Finance' && <FinancePanel empire={empire} now={now} dispatch={dispatch} />}
        {section === 'Market' && <MarketPanel empire={empire} now={competitive?.marketNow ?? now} dispatch={dispatch} />}
        {section === 'Build' && <BuildPanel empire={empire} dispatch={dispatch} showEmpire={() => navigate('Empire')} />}
        {section === 'Ranks' && (competitive?.ranks ?? (
          <section className="panel section-content">
            <h2>World rankings</h2>
            <p>Open a private world in Online mode to compare competitive empires.</p>
          </section>
        ))}
        <footer role="status" className={(competitive ? competitive.online : status === 'saved') ? 'save-status saved' : 'save-status'}>
          <span aria-hidden="true">●</span> {competitive ? (competitive.online ? 'Authoritative server snapshot' : 'Disconnected · last confirmed snapshot') : saveLabels[status]}
        </footer>
        {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'feedback cost-note' : 'feedback'}>
          {feedback.text}
        </p>}
      </main>
    </>
  )
}
