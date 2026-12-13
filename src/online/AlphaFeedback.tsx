import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { OnlineClient } from './client'
import { sendCompetitive } from './competitiveRequest'

export function AlphaFeedback({ client, origin, player }: { client: OnlineClient; origin: string; player: string }) {
  const retry = useRef<{ fingerprint: string; id: string }>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const category = String(fields.get('category'))
    const message = String(fields.get('message')).trim()
    if (message.length < 12 || message.length > 2000) {
      setError('Enter a description between 12 and 2,000 characters.')
      return
    }
    const fingerprint = JSON.stringify([category, message])
    if (retry.current?.fingerprint !== fingerprint) retry.current = { fingerprint, id: crypto.randomUUID() }
    setBusy(true)
    setError('')
    setReceipt('')
    try {
      const response = await sendCompetitive(client, player, `${origin}/v1/feedback`, { category, message, requestId: retry.current.id })
      const report = await response.json() as { id?: string; error?: string }
      if (!response.ok || !report.id) throw new Error(report.error || 'The report could not be submitted.')
      form.reset()
      retry.current = null
      setReceipt(report.id)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The report could not be submitted. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return <details className="alpha-feedback">
    <summary>Send feedback or report a bug</summary>
    <p>Describe what happened and what you expected. Leave out passwords, invitation codes and personal information.</p>
    <form className="management-form" onSubmit={event => void submit(event)}>
      <label>Report type <select name="category"><option value="bug">Bug</option><option value="feedback">Feedback</option></select></label>
      <label>Description <textarea name="message" rows={4} minLength={12} maxLength={2000} required /></label>
      <button className="outline" disabled={busy} type="submit">{busy ? 'Sending…' : 'Send report'}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {receipt && <p role="status">Report received. Reference {receipt}.</p>}
  </details>
}
