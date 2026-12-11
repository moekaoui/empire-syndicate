import { useCallback, useEffect, useRef, useState } from 'react'
import { money } from '../ui/economyText'
import type { OnlineClient } from './client'
import { sendCompetitive } from './competitiveRequest'
import { RankingHistory } from './RankingHistory'
import { rankingKeys, rankingMetrics } from './rankingProtocol'
import type { RankingMetric, WorldRanking } from './rankingProtocol'

const refreshMs = 65_000

export function WorldRankings({ client, origin, player, world }: {
  client: OnlineClient; origin: string; player: string; world: string
}) {
  const [board, setBoard] = useState<WorldRanking>()
  const [metric, setMetric] = useState<RankingMetric>('netWorth')
  const [selected, setSelected] = useState(player)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const pending = useRef(false)
  const lastRead = useRef(0)

  const refresh = useCallback(async () => {
    if (pending.current) return
    pending.current = true
    lastRead.current = Date.now()
    setLoading(true)
    setError('')
    try {
      const result = await sendCompetitive(client, player, `${origin}/v1/rankings`, { worldId: world })
      if (!result.ok) {
        const failure = await result.json() as { error?: string }
        setError(failure.error ?? 'The standings could not be refreshed.')
      } else {
        setBoard(await result.json() as WorldRanking)
      }
    } catch {
      setError('The standings could not be reached. Try refreshing when your connection returns.')
    } finally {
      pending.current = false
      setLoading(false)
    }
  }, [client, origin, player, world])

  useEffect(() => {
    function refreshIfVisible() {
      if (document.visibilityState === 'visible' && Date.now() - lastRead.current >= refreshMs) void refresh()
    }
    refreshIfVisible()
    const interval = window.setInterval(refreshIfVisible, refreshMs)
    document.addEventListener('visibilitychange', refreshIfVisible)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshIfVisible)
    }
  }, [refresh])

  const roster = board?.players.slice().sort((a, b) =>
    a.ranks[metric] - b.ranks[metric] || a.playerId.localeCompare(b.playerId))
  const profile = roster?.find(entry => entry.playerId === selected)
  return (
    <div className="standings-stack">
      <section className="panel section-content standings-stack">
        <div className="online-row">
          <div><h2>{board ? `${board.worldName} standings` : 'World standings'}</h2>
            {board && <p>{board.players.length} / {board.capacity} members</p>}</div>
          <button className="outline" type="button" disabled={loading} onClick={() => void refresh()}>Refresh standings</button>
        </div>
        {loading && !board && <p role="status">Calculating world standings…</p>}
        {error && <p className="cost-note" role="alert">{error}</p>}
        {board && <>
          <p>Calculated <time dateTime={new Date(board.calculatedAt).toISOString()}>
            {new Date(board.calculatedAt).toLocaleString()}</time>. The server reuses standings for up to one minute.</p>
          <label>Rank by <select value={metric} onChange={event => setMetric(event.target.value as RankingMetric)}>
            {rankingKeys.map(id => <option key={id} value={id}>{rankingMetrics[id]}</option>)}
          </select></label>
          <table className="market-table rankings-table">
            <thead><tr><th scope="col">Rank</th><th scope="col">Member</th><th scope="col">{rankingMetrics[metric]}</th></tr></thead>
            <tbody>{roster?.map(entry => <tr key={entry.playerId}>
              <td>{entry.ranks[metric]}</td>
              <th scope="row"><button type="button" aria-pressed={entry.playerId === selected}
                onClick={() => setSelected(entry.playerId)}>{entry.displayName}</button>
                <small>{entry.host ? 'Host' : 'Member'}{entry.playerId === player ? ' · You' : ''}</small></th>
              <td>{metric === 'size' ? entry.size : money(entry[metric])}</td>
            </tr>)}</tbody>
          </table>
          <p>Tied scores share a rank. Empire size counts built sites. Profit and revenue cover the current estate since its last recovery.</p>
        </>}
      </section>
      {profile && <section className="panel section-content standings-stack" aria-label="Player empire profile">
        <h2>{profile.displayName} · {profile.empireName}</h2>
        <dl className="stats rank-profile">
          <div><dt>Net worth</dt><dd>{money(profile.netWorth)}</dd></div>
          <div><dt>Operating profit</dt><dd>{money(profile.profit)}</dd></div>
          <div><dt>Revenue</dt><dd>{money(profile.revenue)}</dd></div>
          <div><dt>Built sites</dt><dd>{profile.size} / {profile.plots}</dd></div>
        </dl>
      </section>}
      {board && <RankingHistory samples={board.history} />}
    </div>
  )
}
