import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { AccountForm } from './AccountForm'
import { onlineClient } from './client'
import { PlayerProfile } from './PlayerProfile'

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
        <p className="panel online-panel online-notice">Create or join private worlds. Competitive economies are read-only in this release. Each world starts with its own server-created empire and five plots.</p>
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
