import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { economyOrigin } from './competitiveConfig'
import { plots as mapPlots } from '../domain/empire'
import { money } from '../ui/economyText'
import type { OnlineClient } from './client'
import type { Database } from './database.types'

export type World = Database['public']['Tables']['worlds']['Row']
export type Invitation = { world_id: string; invite_code: string; expires_at: string }

interface WorldData {
  players: number
  cashCents: number
  plots: string[]
}

export function WorldDetail({ client, world, player, invitation, updateInvitation, clearInvitation, updateWorld }: {
  client: OnlineClient
  world: World
  player: string
  invitation?: Invitation
  updateInvitation: (invite: Invitation) => void
  clearInvitation: (id: string) => void
  updateWorld: (world: World) => void
}) {
  const [details, setDetails] = useState<WorldData>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [copiedCode, setCopiedCode] = useState('')
  const [refresh, setRefresh] = useState(0)
  const id = world.id

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const [roster, estate, plots] = await Promise.all([
        client.from('world_members').select('player_id', { count: 'exact', head: true })
          .eq('world_id', id).abortSignal(controller.signal),
        client.from('competitive_empires').select('cash_cents').eq('world_id', id).eq('player_id', player)
          .abortSignal(controller.signal).single(),
        client.from('competitive_plots').select('plot_key').eq('world_id', id).eq('player_id', player)
          .abortSignal(controller.signal),
      ])
      if (controller.signal.aborted) return
      if (roster.error || estate.error || plots.error || !estate.data || !plots.data || roster.count === null) {
        setError('World details could not be loaded.')
        return
      }
      setDetails({ players: roster.count, cashCents: estate.data.cash_cents, plots: plots.data.map(plot => plot.plot_key) })
    }
    void load()
    return () => controller.abort()
  }, [client, id, player, refresh])

  async function rotate() {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data, error } = await client.rpc('regenerate_world_invite', { p_world_id: id }).single()
      if (error || !data) setError(error?.message ?? 'The invitation could not be regenerated.')
      else updateInvitation({ world_id: id, ...data })
    } finally {
      setBusy(false)
    }
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const capacity = Number(form.get('capacity'))
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { error } = await client.rpc('update_world_settings', { p_world_id: id, p_name: name, p_capacity: capacity })
      if (error) setError(error.message)
      else {
        updateWorld({ ...world, name, capacity })
        setNotice('World settings saved.')
      }
    } catch {
      setError('World settings could not be reached. Refresh details and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function revokeInvite() {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { error } = await client.rpc('revoke_world_invite', { p_world_id: id })
      if (error) setError(error.message)
      else {
        clearInvitation(id)
        setNotice('Invitation revoked. Current members keep their access.')
      }
    } catch {
      setError('The invitation could not be reached. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel online-panel" aria-label="World details">
      <header className="online-row">
        <div><h2>{world.name}</h2><p>Private world · {world.owner_id === player ? 'Host' : 'Member'}</p></div>
        <button type="button" className="outline" onClick={() => { setError(''); setRefresh(current => current + 1) }}>Refresh details</button>
      </header>
      {error && <p className="cost-note" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {details ? (
        <>
          <dl className="stats">
            <div><dt>Players</dt><dd>{details.players} / {world.capacity}</dd></div>
            <div><dt>Your world balance</dt><dd>{money(details.cashCents)}</dd></div>
          </dl>
          {economyOrigin && <a className="mode-link" href={`/?mode=online&world=${id}`}>Open competitive estate</a>}
          <div>
            <h3>{details.plots.length > 5 ? 'Owned plots' : 'Starter plots'} · {details.plots.length}</h3>
            <ul className="online-plot-list">
              {details.plots.map(key => <li key={key}>{mapPlots.find(plot => plot.id === key)?.name ?? key}</li>)}
            </ul>
          </div>
        </>
      ) : !error && <p role="status">Loading your world…</p>}
      {world.owner_id === player && (
        <section className="invite-panel" aria-label="Host management">
          <h3>World settings</h3>
          <form key={`${world.name}:${world.capacity}`} className="management-form" onSubmit={event => void saveSettings(event)}>
            <label>Rename world <input name="name" maxLength={60} defaultValue={world.name} required /></label>
            <label>World capacity <input name="capacity" type="number" min={details?.players ?? 1} max={20}
              step={1} defaultValue={world.capacity} required /></label>
            <button className="outline" type="submit" disabled={busy}>Save world settings</button>
          </form>
          <h3>World invitation</h3>
          {invitation && (
            <>
              <label>Invitation code <input readOnly value={invitation.invite_code} spellCheck={false} /></label>
              <p>Expires {new Date(invitation.expires_at).toLocaleString()}. Share with players you want to invite.</p>
              <button type="button" className="outline" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(invitation.invite_code)
                  setCopiedCode(invitation.invite_code)
                } catch {
                  setError('Select the invitation code to copy it manually.')
                }
              }}>{copiedCode === invitation.invite_code ? 'Copied' : 'Copy invitation code'}</button>
            </>
          )}
          <p>Regenerating issues a new seven-day code and immediately revokes the previous code.</p>
          <button type="button" className="outline" disabled={busy} onClick={() => void rotate()}>Regenerate invitation</button>
          <button type="button" className="outline" disabled={busy} onClick={() => void revokeInvite()}>Revoke invitation</button>
        </section>
      )}
    </section>
  )
}
