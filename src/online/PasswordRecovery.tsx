import { useState } from 'react'
import type { FormEvent } from 'react'
import type { OnlineClient } from './client'

export function PasswordRecovery({ client, done }: { client: OnlineClient; done: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const password = String(new FormData(event.currentTarget).get('password'))
    setBusy(true)
    setError('')
    try {
      const result = await client.auth.updateUser({ password })
      if (result.error) setError('The password could not be updated. Choose a different password or request a new link.')
      else done()
    } catch {
      setError('Unable to reach the account service. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="panel online-panel">
    <h1>Choose a new password</h1>
    <form className="management-form" onSubmit={event => void submit(event)}>
      <label>New password <input name="password" type="password" autoComplete="new-password" minLength={12} required /></label>
      <button type="submit" className="primary" disabled={busy}>Save password</button>
    </form>
    {error && <p role="alert">{error}</p>}
  </section>
}
