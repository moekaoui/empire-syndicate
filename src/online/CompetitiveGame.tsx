import { AlphaFeedback } from './AlphaFeedback'
import type { ProcurementAction } from '../domain/procurement'
import type { VisitReport } from '../domain/briefing'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Game } from '../ui/App'
import type { Action } from '../simulation/actions'
import { sendCompetitive } from './competitiveRequest'
import { WorldRankings } from './WorldRankings'
import type { OnlineClient } from './client'
import type { CompetitiveIntent, CompetitiveResponse } from './economyProtocol'

function readPending(key: string): CompetitiveIntent | undefined {
  try {
    const value: CompetitiveIntent | null = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (value && typeof value.requestId === 'string' && value.action) return value
  } catch {
    // The request can still be retried during this session if storage is blocked.
  }
}

export function CompetitiveGame({ client, origin, player, world }: {
  client: OnlineClient; origin: string; player: string; world: string
}) {
  const key = `empire-command:${player}:${world}`
  const pending = useRef<CompetitiveIntent | undefined>(undefined)
  const busy = useRef(false)
  const [snapshot, setSnapshot] = useState<(CompetitiveResponse & { receivedAt: number })>()
  const [report, setReport] = useState<VisitReport>()
  const [tick, setTick] = useState(0)
  const [offline, setOffline] = useState<CompetitiveResponse['offline']>()
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>()
  const [connection, setConnection] = useState('')
  const [showRetry, setShowRetry] = useState(false)

  const savePending = useCallback((intent?: CompetitiveIntent) => {
    pending.current = intent
    try {
      if (intent) sessionStorage.setItem(key, JSON.stringify(intent))
      else sessionStorage.removeItem(key)
    } catch {
      // The in-memory copy remains available for this page.
    }
    setShowRetry(Boolean(intent))
  }, [key])

  const request = useCallback(async (action?: Action | ProcurementAction, success?: string) => {
    if (busy.current) {
      if (action) setFeedback({ error: true, text: 'A request is still running. Try again when it completes.' })
      return false
    }
    if (action && pending.current) {
      setFeedback({ error: true, text: 'Retry the outstanding action before making another change.' })
      return false
    }
    busy.current = true
    const intent = pending.current ?? { requestId: crypto.randomUUID(), action: action ?? null }
    if (action) savePending(intent)
    try {
      const response = await sendCompetitive(client, player, `${origin}/v1/economy`, { worldId: world, ...intent })
      if (!response.ok) {
        const failure: { error?: string } = await response.json()
        if ([400, 409, 413].includes(response.status)) {
          savePending()
          if (intent.action) {
            setFeedback({ error: true, text: failure.error ?? 'The command was rejected.' })
            return false
          }
        }
        setConnection(failure.error ?? 'The economy service is unavailable.')
        return false
      }
      const data: CompetitiveResponse = await response.json()
      if (!data.empire || typeof data.revision !== 'string') throw new Error('Invalid economy response')
      function showSnapshot(snapshot: CompetitiveResponse) {
        const receivedAt = performance.now()
        setSnapshot(previous => previous && (BigInt(previous.revision) > BigInt(snapshot.revision) ||
          (previous.revision === snapshot.revision && previous.now > snapshot.now)) ? previous : { ...snapshot, receivedAt })
      }
      showSnapshot(data)
      if (data.offline) setOffline(data.offline)
      if (intent.action) savePending()
      setConnection('')
      if (intent.action && !action) {
        // The receipt can predate actions from another device.
        try {
          const current = await sendCompetitive(client, player, `${origin}/v1/economy`, {
            worldId: world, requestId: crypto.randomUUID(), action: null,
          })
          if (!current.ok) throw new Error('Estate refresh failed')
          const live: CompetitiveResponse = await current.json()
          showSnapshot(live)
          if (live.offline) setOffline(live.offline)
        } catch {
          setConnection('The action was confirmed. Reconnect to refresh your estate.')
        }
      }
      if (intent.action) setFeedback(data.error ? { error: true, text: data.error } :
        success ? { error: false, text: success } : action ? undefined : { error: false, text: 'Outstanding action confirmed.' })
      return !data.error
    } catch {
      setConnection('The estate could not be reached or your session could not be verified.')
      return false
    } finally {
      busy.current = false
    }
  }, [client, origin, player, savePending, world])

  useEffect(() => {
    function refresh() {
      if (document.visibilityState === 'visible') void request()
    }
    const previous = readPending(key)
    if (!pending.current && previous) savePending(previous)
    refresh()
    const interval = window.setInterval(refresh, 15_000)
    const clock = window.setInterval(() => setTick(performance.now()), 1000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(interval)
      window.clearInterval(clock)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [key, request, savePending])

  const loaded = Boolean(snapshot)
  useEffect(() => {
    if (!loaded) return
    let canceled = false
    let busy = false
    let lastRead = 0
    let pendingVisit = true
    async function refreshBriefing() {
      if (!pendingVisit || busy || document.visibilityState !== 'visible') return
      busy = true
      try {
        const response = await sendCompetitive(client, player, `${origin}/v1/briefing`, { worldId: world })
        if (!response.ok) return
        const next: VisitReport = await response.json()
        lastRead = Date.now()
        pendingVisit = false
        if (!canceled) setReport(next)
      } catch {
        // Operational notes stay available from the current confirmed estate.
      } finally {
        busy = false
      }
    }
    function onVisibility() {
      if (document.visibilityState !== 'visible' || Date.now() - lastRead < 30 * 60_000) return
      pendingVisit = true
      void refreshBriefing()
    }
    void refreshBriefing()
    const retry = window.setInterval(() => void refreshBriefing(), 45_000)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      canceled = true
      window.clearInterval(retry)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [client, loaded, origin, player, world])

  const retry = (connection || showRetry) && (
    <div role={connection ? 'alert' : 'status'} className="offline-notice panel">
      <p>{connection || 'Waiting for the server to confirm the action.'}</p>
      <button type="button" className="outline" onClick={() => void request()}>{showRetry ? 'Retry pending action' : 'Reconnect'}</button>
    </div>
  )

  if (!snapshot) return (
    <main className="online-main">
      <a className="mode-link" href="/?mode=online">World lobby</a>
      {retry || <p role="status">Loading your competitive estate…</p>}
    </main>
  )
  return <Game model={{
    empire: snapshot.empire, now: snapshot.now, status: 'saved', dispatch: request,
    market: snapshot.market, report, feedback, offline, dismissOffline: () => setOffline(undefined),
  }} competitive={{
    procurement: snapshot.procurement, procure: request,
    feedbackForm: <AlphaFeedback client={client} origin={origin} player={player} />,
    netWorth: snapshot.netWorth, online: !connection, notice: retry,
    marketNow: snapshot.now + Math.max(0, Math.floor(tick - snapshot.receivedAt)),
    ranks: <WorldRankings client={client} origin={origin} player={player} world={world} />,
  }} />
}
