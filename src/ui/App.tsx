import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useEmpire } from '../application/useEmpire'
import { getBusiness, warehouseUsed } from '../domain/economy'
import { maxEmpireNameLength } from '../domain/empire'
import type { PlotId } from '../domain/empire'
import type { SaveStatus } from '../persistence/localSave'
import { financialSummary } from '../simulation/actions'
import { capacity, completedOpeningOrders, ownedPlots } from '../domain/management'
import { BuildPanel } from './BuildPanel'
import { FinancePanel } from './FinancePanel'
import type { Action } from '../simulation/actions'
import { signalLabels, siteSignals } from '../map/siteSignals'
import type { MapCelebration } from '../map/terrain'
import { primeAudio, playFeedback } from './actionFeedback'
import { DisplaySettings } from './DisplaySettings'
import { FieldGuide } from './FieldGuide'
import { GameToast } from './GameToast'
import { usePlayerPreferences } from './playerPreferences'
import { isCapitalAction, PurchaseDialog } from './PurchaseDialog'
import type { CapitalAction } from './PurchaseDialog'
import { ExecutiveBriefing } from './ExecutiveBriefing'
import { ProcurementDesk } from './ProcurementDesk'
import type { Procure } from './ProcurementDesk'
import type { ProcurementBoard } from '../domain/procurement'
import { SyndicateJournal } from './SyndicateJournal'
import { withMarketEvents } from '../simulation/marketState'
import { activeEconomicEvent } from '../simulation/eventCalendar'
import { eventRules } from '../domain/economicEvents'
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
  { name: 'Journal', icon: '▤' },
  { name: 'Contracts', icon: '▧' },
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
  'empire' | 'status' | 'now' | 'dispatch' | 'feedback' | 'offline' | 'dismissOffline' | 'market' | 'report'> &
  Partial<Pick<ReturnType<typeof useEmpire>, 'enableMarket'>>

export function Game({ model, competitive }: {
  model: GameModel
  competitive?: { netWorth: number; online: boolean; notice: ReactNode; ranks: ReactNode; marketNow: number; procurement?: ProcurementBoard; procure?: Procure; feedbackForm?: ReactNode }
}) {
  const { status, now, dispatch: apply, feedback, offline, dismissOffline } = model
  const publication = model.market ?? { enabled: false, asOf: now, events: [] }
  const empire = useMemo(() => withMarketEvents(model.empire, model.market?.events ?? []), [model.empire, model.market])
  const activeEvent = activeEconomicEvent(model.market?.events, publication.asOf)
  const [section, setSection] = useState<Section>('Empire')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const { preferences, setPreferences, systemMotion } = usePlayerPreferences()
  const reduceMotion = systemMotion || preferences.reduceMotion
  const [settings, setSettings] = useState(false)
  const [purchase, setPurchase] = useState<{ action: CapitalAction; text?: string; settle: (value: boolean) => void }>()
  const [celebration, setCelebration] = useState<MapCelebration>()
  const signals = useMemo(() => siteSignals(empire, now), [empire, now])
  const awards = completedOpeningOrders(empire.management.openingOrders)
  const [seenAwards, setSeenAwards] = useState(awards)
  const objective = useMemo(() => awards > seenAwards
    ? { text: 'Opening order completed. Your award was credited.', error: false } : undefined, [awards, seenAwards])

  useEffect(() => {
    if (!celebration) return
    const timer = window.setTimeout(() => setCelebration(undefined), 2800)
    return () => window.clearTimeout(timer)
  }, [celebration])
  const perform = useCallback(async (action: Action, success?: string) => {
    if (action.kind !== 'select') setSeenAwards(awards)
    if (preferences.sound && action.kind !== 'select') primeAudio()
    const accepted = await apply(action, success)
    if (accepted && action.kind !== 'select') {
      const construction = action.kind === 'construct' || action.kind === 'upgrade'
      playFeedback(construction, preferences.sound, preferences.haptics)
      if (construction) setCelebration({ plot: action.plot, kind: action.kind, sequence: performance.now() })
    }
    return accepted
  }, [apply, awards, preferences.sound, preferences.haptics])

  const dispatch = useCallback((action: Action, success?: string) => {
    if (isCapitalAction(action)) return new Promise<boolean>(settle => setPurchase({ action, text: success, settle }))
    return perform(action, success)
  }, [perform])
  const plots = ownedPlots(empire.management.extraPlots)
  const storageCapacity = capacity(empire.management.extraPlots, empire.management.hubLevel)
  const selectPlot = useCallback((plot: PlotId) => { void dispatch({ kind: 'select', plot }) }, [dispatch])

  function navigate(next: Section) {
    setSection(next)
    window.scrollTo(0, 0)
  }

  return (
    <div className="game-shell" data-motion={reduceMotion ? 'reduced' : 'standard'}>
      <header className="topbar">
        <div className="brand"><span className="brand-icon" aria-hidden="true">▥</span><span>Empire <strong>Syndicate</strong></span></div>
        <div className="mode-switch"><span className="local"><span aria-hidden="true" /> {competitive ? 'Competitive' : 'Local game'}</span>
          <a className="mode-link" href="/?mode=online">{competitive ? 'World lobby' : 'Online mode'}</a>
          <button className="icon-button outline" aria-label="Game settings" type="button" onClick={() => setSettings(true)}>⚙︎</button>
        </div>
      </header>

      <nav className="navigation" aria-label="Game sections">
        {sections.map(item => (
          <button key={item.name} type="button" aria-current={section === item.name ? 'page' : undefined}
            onClick={() => navigate(item.name)}>
            <span aria-hidden="true">{item.icon}</span>{item.name}
          </button>
        ))}
      </nav>

      <main className="game-main">
        {competitive?.notice}
        <div className="page-heading district-heading">
          <div>
            <p className="eyebrow">{section === 'Empire' ? 'INDUSTRIAL ESTATE' : 'ESTATE OPERATIONS'}</p>
            <h1>{section === 'Empire' ? empire.name : section === 'Journal' ? 'The Syndicate Journal' : section}</h1>
          </div>
          {section === 'Empire' && !editing && <button className="outline rename-button" type="button" onClick={() => {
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
          <dl className="stats empire-stats">
            <div><dt>Cash balance</dt><dd>{money(empire.cashCents)}</dd></div>
            <div><dt>Net worth</dt><dd>{money(competitive?.netWorth ?? financialSummary(empire, now).netWorth)}</dd></div>
            <div><dt>Warehouse</dt><dd>{warehouseUsed(empire)} <small>/ {storageCapacity} units</small></dd></div>
          </dl>

          <ExecutiveBriefing empire={empire} report={model.report} now={now} market={() => navigate('Market')}
            procurement={competitive?.procurement} contracts={() => navigate('Contracts')} />

          <div className="dashboard">
            <section className="panel map-panel" aria-labelledby="territory-title">
              <div className="panel-head">
                <h2 id="territory-title">Territory map</h2>
                <span>Drag to pan · Pinch to zoom</span>
              </div>
              <Suspense fallback={<div className="map"><p className="map-message" role="status">Loading territory map…</p></div>}>
                <EmpireMap selected={empire.selectedPlotId} buildings={empire.buildings} extraPlots={empire.management.extraPlots}
                  signals={signals} animate={preferences.animations && !reduceMotion} celebration={celebration} onSelect={selectPlot} />
              </Suspense>
              <div className="map-footer" aria-label="Map legend">
                <span className="map-legend selected"><b aria-hidden="true">◇</b> Selected</span>
                <span className="map-legend active"><b aria-hidden="true">▶︎</b> Ready</span>
                <span className="map-legend paused"><b aria-hidden="true">Ⅱ</b> Paused</span>
                <span className="map-legend maintenance"><b aria-hidden="true">◆</b> Wear</span>
                <span className="map-legend shortage"><b aria-hidden="true">!</b> Blocked</span>
              </div>
            </section>
            {!preferences.hideGuide && <FieldGuide empire={empire} openBuild={() => navigate('Build')} openMarket={() => navigate('Market')}
              competitive={Boolean(competitive)} dismiss={() => setPreferences({ ...preferences, hideGuide: true })} />}
            <section className="panel plots-panel" aria-labelledby="plots-title">
              <div className="panel-head"><h2 id="plots-title">Your plots</h2><span>{plots.length} total</span></div>
              <PlotDetails key={empire.selectedPlotId} empire={empire} now={now} dispatch={dispatch}
                showBuild={() => navigate('Build')} showMarket={() => navigate('Market')} />
              <ul className="plot-list">
                {plots.map((plot, index) => {
                  const building = empire.buildings[plot.id]
                  const signal = signals[plot.id]
                  return (
                    <li key={plot.id}>
                      <button type="button" aria-pressed={plot.id === empire.selectedPlotId}
                        onClick={() => selectPlot(plot.id)}>
                        <span className="plot-number">{String(index + 1).padStart(2, '0')}</span>
                        <span className="plot-row-name">{plot.name}<small>{building ? getBusiness(building.business).name : 'Vacant'}</small></span>
                        {signal && <span className={`plot-chip ${signal.mode}`} title={signalLabels[signal.mode]}>
                          <span aria-hidden="true">{{ active: '▶︎', paused: 'Ⅱ', maintenance: '◆', shortage: '!' }[signal.mode]}</span>
                          <span className="sr-only">{signalLabels[signal.mode]}</span>
                        </span>}
                        <span className="plot-arrow" aria-hidden="true">›</span>
                      </button>
                    </li>
                  )
                })}
              </ul>

            </section>
          </div>

          {competitive && <p className="panel cost-note competitive-debt">Offline production is capped at 24 hours. Loan installments and interest continue on calendar days while you are away.</p>}
        </>}
        {section === 'Finance' && <FinancePanel empire={empire} now={now} dispatch={dispatch} competitive={Boolean(competitive)} />}
        {section === 'Market' && <>
          {activeEvent && <div className="panel market-news">
            <p>{eventRules[activeEvent.kind].headline}</p>
            <button className="outline" type="button" onClick={() => navigate('Journal')}>Read the Journal</button>
          </div>}
          <MarketPanel empire={empire} now={competitive?.marketNow ?? now} dispatch={dispatch} />
        </>}
        {section === 'Journal' && <SyndicateJournal publication={publication} seed={empire.management.marketSeed}
          offers={competitive?.procurement?.offers} contracts={() => navigate('Contracts')}
          enable={status === 'saved' || status === 'new' ? model.enableMarket : undefined} />}
        {section === 'Contracts' && <ProcurementDesk empire={empire} board={competitive?.procurement}
          now={competitive?.marketNow ?? now} run={competitive?.procure} />}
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
      </main>
      <GameToast message={feedback?.error ? feedback : objective ?? feedback} />
      {settings && <DisplaySettings state={preferences} systemMotion={systemMotion}
        set={setPreferences} feedback={competitive?.feedbackForm} close={() => setSettings(false)} />}
      {purchase && <PurchaseDialog empire={empire} now={now} action={purchase.action}
        confirm={() => perform(purchase.action, purchase.text)} close={ok => {
          purchase.settle(ok)
          setPurchase(undefined)
        }} />}
    </div>
  )
}
