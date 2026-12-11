import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { OnlineClient } from './client'
import { WorldDetail } from './WorldDetail'
import type { Invitation, World } from './WorldDetail'

const pageSize = 20

export function WorldLobby({ client, player }: { client: OnlineClient; player: string }) {
  const [worlds, setWorlds] = useState<World[]>()
  const [total, setTotal] = useState(0)
  const [selected, setSelected] = useState<World>()
  const [invite, setInvite] = useState<Invitation>()
  const [page, setPage] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const { data, count, error } = await client.from('worlds').select('*', { count: 'exact' })
        .order('created_at', { ascending: false }).order('id')
        .range(page * pageSize, (page + 1) * pageSize - 1).abortSignal(controller.signal)
      if (controller.signal.aborted) return
      if (error || !data) setError('Your world list could not be loaded.')
      else {
        setWorlds(data)
        setTotal(count ?? 0)
      }
    }
    void load()
    return () => controller.abort()
  }, [client, page, refresh])

  async function showWorld(id: string) {
    const { data, error } = await client.from('worlds').select('*').eq('id', id).single()
    if (error || !data) setError('Membership was saved. Refresh your worlds to open it.')
    else setSelected(data)
    setPage(0)
    setRefresh(current => current + 1)
  }

  async function submit(event: FormEvent<HTMLFormElement>, create: boolean) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const target = event.currentTarget
    setBusy(true)
    setError('')
    try {
      if (create) {
        const { data, error } = await client.rpc('create_world', {
          p_name: String(form.get('name')).trim(), p_capacity: Number(form.get('capacity')),
        }).single()
        if (error || !data) {
          setError(error?.message ?? 'The world could not be created.')
          return
        }
        setInvite(data)
        await showWorld(data.world_id)
      } else {
        const { data, error } = await client.rpc('join_world', { p_invite_code: String(form.get('code')).trim() })
        if (error || !data) {
          setError(error?.message ?? 'The world could not be joined.')
          return
        }
        await showWorld(data)
      }
      target.reset()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="online-stack">
      <div className="online-grid">
        <section className="panel online-panel">
          <h2>Create a private world</h2>
          <form className="management-form" onSubmit={event => void submit(event, true)}>
            <label>World name <input name="name" maxLength={60} required /></label>
            <label>Player capacity, including you
              <input name="capacity" type="number" min={1} max={20} step={1} defaultValue={20} required />
            </label>
            <button type="submit" className="primary" disabled={busy}>Create world</button>
          </form>
        </section>
        <section className="panel online-panel">
          <h2>Join a private world</h2>
          <form className="management-form" onSubmit={event => void submit(event, false)}>
            <label>Join code <input name="code" placeholder="32-character invitation" autoComplete="off"
              spellCheck={false} maxLength={64} required /></label>
            <button type="submit" className="primary" disabled={busy}>Join world</button>
          </form>
        </section>
      </div>
      {error && <p className="panel online-panel cost-note" role="alert">{error}</p>}
      <section className="panel online-panel">
        <header className="online-row">
          <h2>Your worlds</h2>
          <button type="button" className="outline" onClick={() => {
            setError('')
            setRefresh(current => current + 1)
          }}>Refresh worlds</button>
        </header>
        {!worlds && !error && <p role="status">Loading your worlds…</p>}
        {worlds?.length === 0 && <p>Create a world or enter an invitation to get started.</p>}
        <ul className="online-world-list">
          {worlds?.map(world => (
            <li key={world.id}>
              <button type="button" className="outline" aria-pressed={selected?.id === world.id}
                onClick={() => setSelected(world)}>
                {world.name} <small>{world.owner_id === player ? 'Host' : 'Member'}</small>
              </button>
            </li>
          ))}
        </ul>
        {total > pageSize && (
          <div className="online-row">
            <button type="button" className="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous worlds</button>
            <button type="button" className="outline" disabled={(page + 1) * pageSize >= total}
              onClick={() => setPage(page + 1)}>Next worlds</button>
          </div>
        )}
      </section>
      {selected && <WorldDetail key={selected.id} client={client} world={selected} player={player}
        invitation={invite?.world_id === selected.id ? invite : undefined} updateInvitation={setInvite}
        clearInvitation={id => setInvite(previous => previous?.world_id === id ? undefined : previous)}
        updateWorld={world => {
          setSelected(current => current?.id === world.id ? world : current)
          setRefresh(current => current + 1)
        }} />}
    </div>
  )
}
