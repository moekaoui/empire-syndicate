import { lazy, Suspense, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { AlphaFeedback } from './AlphaFeedback'
import { PasswordRecovery } from './PasswordRecovery'
import { sendCompetitive } from './competitiveRequest'
import { AccountForm } from './AccountForm'
import { onlineClient } from './client'
import { economyOrigin } from './competitiveConfig'
import { PlayerProfile } from './PlayerProfile'

const privateAlpha = import.meta.env.VITE_PRIVATE_ALPHA === 'true'
const CompetitiveGame = lazy(async () => ({ default: (await import('./CompetitiveGame')).CompetitiveGame }))

export default function OnlineMode() {
  const client = onlineClient
  const [session, setSession] = useState<Session | null>()
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')
  const [recovering, setRecovering] = useState(() => new URLSearchParams(location.search).get('recover') === '1')
  const [approval, setApproval] = useState<{ player: string; result: 'approved' | 'denied' | 'unavailable' }>()
  const [attempt, setAttempt] = useState(0)
  const player = session?.user.id
  const alphaApproval = approval?.player === player ? approval?.result : undefined

  useEffect(() => {
    if (!client) return
    const { data: { subscription } } = client.auth.onAuthStateChange((event, current) => {
      setSession(current)
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      if (event === 'SIGNED_OUT') {
        setApproval(undefined)
        setRecovering(false)
      }
    })
    return () => subscription.unsubscribe()
  }, [client])

  useEffect(() => {
    if (!privateAlpha || !client || !player || !economyOrigin) return
    let canceled = false
    const endpoint = `${economyOrigin}/v1/access`
    void sendCompetitive(client, player, endpoint, {}).then(response => {
      if (!canceled) setApproval({ player, result: response.ok ? 'approved' : response.status === 403 ? 'denied' : 'unavailable' })
    }).catch(() => {
      if (!canceled) setApproval({ player, result: 'unavailable' })
    })
    return () => { canceled = true }
  }, [client, player, attempt])

  async function signOut() {
    if (!client || signingOut) return
    setSigningOut(true)
    setError('')
    try {
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) setError('Sign-out failed. Try again.')
    } finally {
      setSigningOut(false)
    }
  }

  const world = new URLSearchParams(location.search).get('world')
  if (client && session && recovering) {
    return <main className="online-main">
      <PasswordRecovery client={client} done={() => {
        const target = new URL(location.href)
        target.searchParams.delete('recover')
        history.replaceState(null, '', target)
        setRecovering(false)
      }} />
    </main>
  }
  const canPlay = !privateAlpha || alphaApproval === 'approved'
  if (client && session && canPlay && economyOrigin && world && /^[0-9a-f-]{36}$/i.test(world)) {
    return <Suspense fallback={<p role="status">Loading competitive play…</p>}>
      <CompetitiveGame key={`${session.user.id}:${world}`} client={client} origin={economyOrigin} player={session.user.id} world={world} />
    </Suspense>
  }

  return (
    <>
      <header className="topbar">
        <div className="brand"><span className="brand-icon" aria-hidden="true">▥</span> Empire <strong>Syndicate</strong></div>
        <a className="mode-link" href="/">Local game</a>
      </header>
      <main className="online-main">
        <div className="page-heading">
          <div><p className="eyebrow">COMPETITIVE MODE</p><h1>Online worlds</h1></div>
          {session && <button type="button" className="outline" disabled={signingOut}
            onClick={() => void signOut()}>Sign out</button>}
        </div>
        <p className="panel online-panel online-notice">Create or join private worlds. Each world starts with its own server-created empire and five plots.
          {economyOrigin ? ' Open a world to manage its competitive estate.' : ' Competitive play requires a configured economy service.'}</p>
        <details className="panel online-panel">
          <summary>How competitive worlds work</summary>
          <ul>
            <li>Every member starts with the same cash and land. Each world keeps its own empire. Sign in on another device to continue.</li>
            <li>NPC prices follow the same schedule for all members. All changes must be confirmed by the server.</li>
            <li>Standings compare estate net worth, operating profit, revenue and built sites at a shared server timestamp.</li>
            <li>Only the latest 24 hours can produce while you are away. Loan installments and interest continue on calendar days.</li>
          </ul>
        </details>
        {error && <p className="cost-note" role="alert">{error}</p>}
        {client ? (
          session === undefined ? <p role="status">Checking your session…</p>
            : session ? canPlay ? <>
              <PlayerProfile key={session.user.id} client={client} player={session.user.id} />
              {economyOrigin && <section className="panel online-panel"><AlphaFeedback client={client} origin={economyOrigin} player={session.user.id} /></section>}
            </> : <section className="panel online-panel">
              <h2>Private alpha</h2>
              <p role="status">{alphaApproval === 'denied' ? 'Ask the project owner to approve your confirmed email.' :
                alphaApproval === 'unavailable' || !economyOrigin ? 'Alpha access could not be verified.' : 'Checking alpha access…'}</p>
              {(alphaApproval || !economyOrigin) && <button className="outline" type="button" onClick={() => {
                setApproval(undefined)
                setAttempt(value => value + 1)
              }}>Retry access check</button>}
            </section>
              : <AccountForm client={client} />
        ) : (
          <section className="panel online-panel">
            <h2>Online service unavailable</h2>
            <p>This build requires a Supabase URL and public key for online play. Local play is available.</p>
            <a className="mode-link" href="/">Open local game</a>
          </section>
        )}
      </main>
    </>
  )
}
