import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import process from 'node:process'
import test from 'node:test'

test('the packaged Vercel function starts in native Node and requires authentication', async () => {
  process.env.VERCEL = '1'
  process.env.VITE_PRIVATE_ALPHA = 'true'
  process.env.PRIVATE_ALPHA = 'true'
  process.env.VITE_COMPETITIVE_API_URL = 'same-origin'
  process.env.SUPABASE_URL = 'https://supabase.example.test'
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_deployment_test'
  process.env.COMPETITIVE_WEB_ORIGIN = 'https://empire.example.test'
  process.env.COMPETITIVE_DATABASE_URL =
    'postgresql://empire_economy_login:placeholder@database.example.test/postgres?sslmode=verify-full'

  const { default: handler } = await import('../api/v1/[endpoint].mjs')
  const server = createServer(handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')

  try {
    const endpoint = `http://127.0.0.1:${server.address().port}/api/v1/access`
    const response = await globalThis.fetch(endpoint, { method: 'POST' })
    assert.equal(response.status, 401)
    assert.equal((await response.json()).error, 'Sign in to access your world.')
    assert.ok(response.headers.get('x-request-id'))
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
})
