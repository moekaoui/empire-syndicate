import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { OnlineClient } from './client'
import { WorldLobby } from './WorldLobby'

export function PlayerProfile({ client, player }: { client: OnlineClient; player: string }) {
  const [name, setName] = useState<string | null>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const { data, error } = await client.from('player_profiles').select('display_name').eq('id', player)
        .abortSignal(controller.signal).maybeSingle()
      if (controller.signal.aborted) return
      if (error) setError('Your player profile could not be loaded.')
      else setName(data?.display_name ?? null)
    }
    void load()
    return () => controller.abort()
  }, [client, player, refresh])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    setError('')
    setBusy(true)
    try {
      const { data, error } = await client.rpc('save_player_profile', {
        p_display_name: String(form.get('displayName')).trim(),
      })
      if (error || !data) setError(error?.message ?? 'Your profile could not be saved.')
      else setName(data.display_name)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="online-stack">
      <section className="panel online-panel">
        <h2>{name ? `Player profile · ${name}` : 'Player profile'}</h2>
        {name === undefined && !error && <p role="status">Loading your profile…</p>}
        {name === undefined && error && <button type="button" className="outline" onClick={() => {
          setError('')
          setRefresh(current => current + 1)
        }}>Retry profile</button>}
        {name !== undefined && (
          <form className="online-row profile-form" onSubmit={event => void save(event)} key={name}>
            <label>Display name <input name="displayName" maxLength={40} defaultValue={name ?? ''} required /></label>
            <button type="submit" className="outline" disabled={busy}>Save profile</button>
          </form>
        )}
        {error && <p className="cost-note" role="alert">{error}</p>}
      </section>
      {name && <WorldLobby client={client} player={player} />}
    </div>
  )
}
