import type { OnlineClient } from './client'

export async function sendCompetitive(client: OnlineClient, player: string, endpoint: string, body: unknown) {
  const { data: { session } } = await client.auth.getSession()
  if (session?.user.id !== player) throw new Error('Sign in again and retry the outstanding request.')
  const send = (token: string) => fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  })
  const initial = await send(session.access_token)
  if (initial.status !== 401) return initial

  const { data: { session: renewed } } = await client.auth.refreshSession()
  return renewed?.user.id === player ? send(renewed.access_token) : initial
}
