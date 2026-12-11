import { lazy, Suspense, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { AccountForm } from './AccountForm'
import { onlineClient } from './client'
import { economyOrigin } from './competitiveConfig'
import { PlayerProfile } from './PlayerProfile'

const CompetitiveGame = lazy(async () => ({ default: (await import('./CompetitiveGame')).CompetitiveGame }))

export default function OnlineMode() {
  const client = onlineClient
  const [session, setSession] = useState<Session | null>()
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!client) return
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, current) => setSession(current))
    return () => subscription.unsubscribe()
  }, [client])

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
  if (client && session && economyOrigin && world && /^[0-9a-f-]{36}$/i.test(world)) {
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
            : session ? <PlayerProfile key={session.user.id} client={client} player={session.user.id} />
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
