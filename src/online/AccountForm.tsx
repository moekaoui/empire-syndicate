import { useState } from 'react'
import type { FormEvent } from 'react'
import type { OnlineClient } from './client'

export function AccountForm({ client }: { client: OnlineClient }) {
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email')).trim()
    const password = String(form.get('password'))
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (register) {
        const { error, data } = await client.auth.signUp({
          email, password, options: { emailRedirectTo: new URL('/?mode=online', window.location.origin).href },
        })
        if (error) setError(error.message)
        else if (!data.session) setNotice('Check your email and open the confirmation link in this browser.')
      } else {
        const { error } = await client.auth.signInWithPassword({ email, password })
        if (error) setError(error.message)
      }
    } catch {
      setError('Unable to reach the account service. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel online-panel auth-panel">
      <h2>{register ? 'Create a player account' : 'Sign in to play online'}</h2>
      <form className="management-form" onSubmit={event => void submit(event)}>
        <label>Email <input name="email" type="email" autoComplete="email" required /></label>
        <label>Password <input name="password" type="password" key={String(register)}
          minLength={register ? 6 : undefined} autoComplete={register ? 'new-password' : 'current-password'} required /></label>
        <button type="submit" className="primary" disabled={busy}>{register ? 'Create account' : 'Sign in'}</button>
      </form>
      {error && <p className="cost-note" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <button type="button" className="outline" disabled={busy} onClick={() => {
        setRegister(!register)
        setNotice('')
        setError('')
      }}>{register ? 'Back to sign in' : 'Create an account'}</button>
    </section>
  )
}
