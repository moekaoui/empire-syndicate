import { useState } from 'react'
import type { FormEvent } from 'react'
import type { OnlineClient } from './client'

export function AccountForm({ client }: { client: OnlineClient }) {
  const [mode, setMode] = useState<'signin' | 'register' | 'reset'>('signin')
  const register = mode === 'register'
  const reset = mode === 'reset'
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
      const redirectTo = new URL('/?mode=online', window.location.origin).href
      if (reset) {
        const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${redirectTo}&recover=1` })
        if (error && (!error.status || error.status >= 500 || error.status === 429)) setError('The recovery request could not be submitted. Try again later.')
        else setNotice('If an account can be recovered, open the email link in this browser.')
      } else if (register) {
        const { error, data } = await client.auth.signUp({
          email, password, options: { emailRedirectTo: redirectTo },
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
      <h2>{reset ? 'Recover your account' : register ? 'Create a player account' : 'Sign in to play online'}</h2>
      <form className="management-form" onSubmit={event => void submit(event)}>
        <label>Email <input name="email" type="email" autoComplete="email" required /></label>
        {!reset && <label>Password <input name="password" type="password" key={String(register)}
          minLength={register && import.meta.env.VITE_PRIVATE_ALPHA === 'true' ? 12 : register ? 6 : undefined}
          autoComplete={register ? 'new-password' : 'current-password'} required /></label>}
        <button type="submit" className="primary" disabled={busy}>{reset ? 'Send recovery link' : register ? 'Create account' : 'Sign in'}</button>
      </form>
      {error && <p className="cost-note" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <button type="button" className="outline" disabled={busy} onClick={() => {
        setMode(mode === 'signin' ? 'register' : 'signin')
        setNotice('')
        setError('')
      }}>{mode === 'signin' ? 'Create an account' : 'Back to sign in'}</button>
      {mode === 'signin' && <button type="button" className="outline" disabled={busy} onClick={() => {
        setMode('reset')
        setNotice('')
        setError('')
      }}>Forgot password</button>}
    </section>
  )
}
