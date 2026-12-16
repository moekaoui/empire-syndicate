import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useEmpire } from '../application/useEmpire'
import { getBusiness } from '../domain/economy'
import type { ResourceId } from '../domain/economy'
import { maxEmpireNameLength, plots } from '../domain/empire'
import type { PlotId } from '../domain/empire'
import { completedOpeningOrders } from '../domain/management'
import { eventRules } from '../domain/economicEvents'
import type { ProcurementBoard } from '../domain/procurement'
import type { SaveStatus } from '../persistence/localSave'
import { financialSummary } from '../simulation/actions'
import type { Action } from '../simulation/actions'
import { withMarketEvents } from '../simulation/marketState'
import { activeEconomicEvent } from '../simulation/eventCalendar'
import { siteSignals } from '../map/siteSignals'
import type { MapCelebration } from '../map/terrain'
import { primeAudio, playFeedback } from './actionFeedback'
import { ConstructionCatalogue, TerritoryInvestments } from './BuildPanel'
import { DisplaySettings } from './DisplaySettings'
import { EstateMap, PlotPicker } from './EstateMap'
import { EstateNavigation } from './EstateNavigation'
import type { EstateScreen } from './EstateNavigation'
import { ExecutiveBriefing } from './ExecutiveBriefing'
import { FieldGuide } from './FieldGuide'
import { FinancePanel } from './FinancePanel'
import { GameDialog } from './GameDialog'
import { GameToast } from './GameToast'
import { MarketPanel } from './MarketPanel'
import { PlotDetails } from './PlotDetails'
import { ProcurementDesk } from './ProcurementDesk'
import type { Procure } from './ProcurementDesk'
import { isCapitalAction, PurchaseDialog } from './PurchaseDialog'
import type { CapitalAction } from './PurchaseDialog'
import { EstateHeader, InventoryDetails, resourceNames } from './ResourceHud'
import { SyndicateJournal } from './SyndicateJournal'
import { usePlayerPreferences } from './playerPreferences'

const saveLabels: Record<SaveStatus, string> = {
  new: 'New local empire',
  saved: 'Saved on this device',
  corrupt: 'Unreadable save preserved. Changes are temporary.',
  unsupported: 'Unsupported save version preserved. Changes are temporary.',
  unavailable: 'Storage unavailable. Changes may be lost on reload.',
}

type Sheet = { kind: 'plots' } | { kind: 'plot'; plot: PlotId } | { kind: 'resource'; resource: ResourceId }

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
  const [screen, setScreen] = useState<EstateScreen>('Empire')
  const [sheet, setSheet] = useState<Sheet>()
  const [focusedPlot, setFocusedPlot] = useState<PlotId>()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const screenHeading = useRef<HTMLHeadingElement>(null)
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

  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0
    screenHeading.current?.focus({ preventScroll: true })
  }, [screen])

  const perform = useCallback(async (action: Action, success?: string) => {
    if (action.kind !== 'select') setSeenAwards(awards)
    if (preferences.sound && action.kind !== 'select') primeAudio()
    const accepted = await apply(action, success)
    if (accepted && action.kind !== 'select') {
      const construction = action.kind === 'construct' || action.kind === 'upgrade'
      playFeedback(construction, preferences.sound, preferences.haptics)
      if (construction) setCelebration({ plot: action.plot, kind: action.kind, sequence: performance.now() })
      if (action.kind === 'construct') setSheet(current => current?.kind === 'plot' && current.plot === action.plot ? undefined : current)
      if (action.kind === 'release-land') setFocusedPlot(current => current === action.plot ? undefined : current)
    }
    return accepted
  }, [apply, awards, preferences.sound, preferences.haptics])

  const dispatch = useCallback((action: Action, success?: string) => {
    if (isCapitalAction(action)) return new Promise<boolean>(settle => setPurchase({ action, text: success, settle }))
    return perform(action, success)
  }, [perform])

  const openPlot = useCallback((plot: PlotId) => {
    setFocusedPlot(plot)
    setSheet({ kind: 'plot', plot })
    if (plot !== empire.selectedPlotId) void dispatch({ kind: 'select', plot })
  }, [dispatch, empire.selectedPlotId])
  const openResource = useCallback((resource: ResourceId) => setSheet({ kind: 'resource', resource }), [])
  const openPlots = useCallback(() => setSheet({ kind: 'plots' }), [])
  const navigate = useCallback((next: EstateScreen) => {
    setSheet(undefined)
    setEditing(false)
    setScreen(next)
  }, [])

  const selected = focusedPlot ?? empire.selectedPlotId
  const inspectedPlot = sheet?.kind === 'plot' && plots.find(plot => plot.id === sheet.plot)
  const building = inspectedPlot ? empire.buildings[inspectedPlot.id] : undefined
  const saveStatus = competitive ? (competitive.online ? 'Authoritative server snapshot' : 'Disconnected · last confirmed snapshot') : saveLabels[status]
  const countdownNow = competitive?.marketNow ?? now

  function openConstruction() {
    setScreen('Empire')
    openPlot(selected)
  }

  return (
    <div className="game-shell estate-shell" data-motion={reduceMotion ? 'reduced' : 'standard'}>
      <EstateHeader empire={empire} netWorth={competitive?.netWorth ?? financialSummary(empire, now).netWorth} onResource={openResource} />
      <main className="estate-main">
        <EstateMap empire={empire} selected={selected} signals={signals} visible={screen === 'Empire'}
          animate={preferences.animations && !reduceMotion} celebration={celebration} onPlot={openPlot} onPlotList={openPlots} />
        {screen !== 'Empire' && <div className="estate-screen" ref={scroller}>
          <div className="estate-screen-inner">
            <div className="estate-page-heading">
              {(screen === 'Rankings' || screen === 'Territory') && <button className="outline" type="button" onClick={() => navigate('More')}>Back to More</button>}
              <h1 ref={screenHeading} tabIndex={-1}>{screen === 'Journal' ? 'The Syndicate Journal' : screen}</h1>
            </div>
            {screen === 'Finances' && <FinancePanel empire={empire} now={now} dispatch={dispatch} competitive={Boolean(competitive)} />}
            {screen === 'Market' && <>
              {activeEvent && <div className="panel market-news">
                <p>{eventRules[activeEvent.kind].headline}</p>
                <button className="outline" type="button" onClick={() => navigate('Journal')}>Read the Journal</button>
              </div>}
              <MarketPanel empire={empire} now={countdownNow} dispatch={dispatch} />
            </>}
            {screen === 'Journal' && <SyndicateJournal publication={publication} seed={empire.management.marketSeed}
              offers={competitive?.procurement?.offers} contracts={() => navigate('Contracts')}
              enable={status === 'saved' || status === 'new' ? model.enableMarket : undefined} />}
            {screen === 'Contracts' && <ProcurementDesk empire={empire} board={competitive?.procurement}
              now={countdownNow} run={competitive?.procure} />}
            {screen === 'Territory' && <TerritoryInvestments empire={empire} dispatch={dispatch} />}
            {screen === 'Rankings' && (competitive?.ranks ?? (
              <section className="panel section-content"><h2>World rankings</h2>
                <p>Open a private world in Online mode to compare competitive empires.</p></section>
            ))}
            {screen === 'More' && <>
              <div className="estate-more-menu">
                <button className="outline" type="button" onClick={() => navigate('Territory')}>Territory &amp; logistics</button>
                <button className="outline" type="button" onClick={() => navigate('Rankings')}>World rankings</button>
                <button className="outline" type="button" onClick={() => setSettings(true)}>Game settings</button>
                <button className="outline" type="button" onClick={() => { setDraft(empire.name); setEditing(true) }}>Rename empire</button>
                <a className="outline" href="/?mode=online">{competitive ? 'World lobby' : 'Online mode'}</a>
              </div>
              {editing && <form className="rename" onSubmit={event => {
                event.preventDefault()
                void dispatch({ kind: 'rename', name: draft }, 'Empire renamed.').then(ok => { if (ok) setEditing(false) })
              }}>
                <label htmlFor="empire-name">Empire name</label>
                <div className="rename-row">
                  <input id="empire-name" value={draft} onChange={event => setDraft(event.target.value)} maxLength={maxEmpireNameLength} required />
                  <button className="primary" type="submit">Save</button>
                  <button className="outline" type="button" onClick={() => setEditing(false)}>Cancel</button>
                </div>
              </form>}
              <ExecutiveBriefing empire={empire} report={model.report} now={now} market={() => navigate('Market')}
                procurement={competitive?.procurement} contracts={() => navigate('Contracts')} />
              {!preferences.hideGuide && <FieldGuide empire={empire} openBuild={openConstruction} openMarket={() => navigate('Market')}
                competitive={Boolean(competitive)} dismiss={() => setPreferences({ ...preferences, hideGuide: true })} />}
              {competitive && <p className="panel cost-note competitive-debt">Offline production is capped at 24 hours. Loan installments and interest continue on calendar days while you are away.</p>}
              <footer role="status" className={(competitive ? competitive.online : status === 'saved') ? 'save-status saved' : 'save-status'}>
                <span aria-hidden="true">●</span> {saveStatus}
              </footer>
            </>}
          </div>
        </div>}
        {(competitive?.notice || offline || (!competitive && status !== 'saved' && status !== 'new')) &&
          <div className="estate-notices">
            {competitive?.notice}
            {offline && <div className="offline-notice panel" role="status">
              <p><strong>Offline production</strong> · {offline.produced} completed and {offline.skipped} blocked cycles.
                {offline.capped && ' Production was limited to the latest 24 hours.'}</p>
              <button className="outline" type="button" onClick={dismissOffline}>Dismiss</button>
            </div>}
            {!competitive && status !== 'saved' && status !== 'new' && <p className="panel estate-storage-warning" role="status">{saveStatus}</p>}
          </div>}
      </main>
      <EstateNavigation screen={screen} onNavigate={navigate} />
      <GameToast message={feedback?.error ? feedback : objective ?? feedback} />
      {sheet?.kind === 'plots' && <GameDialog title="Your plots" sheet closing={() => setSheet(undefined)}>
        <PlotPicker empire={empire} selected={selected} signals={signals} onPlot={openPlot} />
      </GameDialog>}
      {sheet?.kind === 'plot' && inspectedPlot && <GameDialog key={sheet.plot}
        title={building ? `${getBusiness(building.business).name} · Level ${building.level}` : `Build at ${inspectedPlot.name}`}
        sheet closing={() => setSheet(undefined)}>
        {building ? <>
          <p className="sheet-site-name">{inspectedPlot.name}</p>
          <PlotDetails empire={empire} plot={sheet.plot} now={now} countdownNow={countdownNow} dispatch={dispatch} showMarket={() => navigate('Market')} />
        </> : <ConstructionCatalogue empire={empire} plot={sheet.plot} now={now} dispatch={dispatch} />}
      </GameDialog>}
      {sheet?.kind === 'resource' && <GameDialog title={resourceNames[sheet.resource]} sheet closing={() => setSheet(undefined)}>
        <InventoryDetails empire={empire} resource={sheet.resource} now={now} onMarket={() => navigate('Market')} />
      </GameDialog>}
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
