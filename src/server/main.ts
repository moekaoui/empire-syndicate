import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { loadEnvFile } from 'node:process'
import { createClient } from '@supabase/supabase-js'
import { Pool } from 'pg'
import { readOnlineConfig, readServiceOrigin } from '../online/config'
import { commandSchema } from './command'
import { RequestError, runCommand } from './economy'

try {
  loadEnvFile('.env.local')
} catch (error) {
  if (!(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')) throw error
}

const env = process.env
const authConfig = readOnlineConfig(env.SUPABASE_URL ?? env.VITE_SUPABASE_URL,
  env.SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY)
const appOrigin = readServiceOrigin(env.COMPETITIVE_WEB_ORIGIN)
const port = Number(env.COMPETITIVE_PORT ?? 54336)
const database = env.COMPETITIVE_DATABASE_URL
if (!authConfig || !appOrigin || !database || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Configure database URL, Supabase URL and public key, web origin, and a valid port. See ONLINE_SETUP.md.')
}

const auth = createClient(authConfig.url, authConfig.key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
}).auth
const pool = new Pool({ connectionString: database, max: 10, connectionTimeoutMillis: 5000, statement_timeout: 15000 })
pool.on('error', () => console.error('Competitive PostgreSQL connection failed.'))

function json(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(data))
}

async function readCommand(request: IncomingMessage) {
  const parts: Buffer[] = []
  let size = 0
  for await (const part of request.iterator({ destroyOnReturn: false })) {
    size += part.length
    if (size > 4096) {
      request.resume()
      throw new RequestError(413, 'Command is too large.')
    }
    parts.push(part)
  }
  let body: unknown
  try {
    body = JSON.parse(Buffer.concat(parts).toString('utf8'))
  } catch {
    throw new RequestError(400, 'Invalid command JSON.')
  }
  const parsed = commandSchema.safeParse(body)
  if (!parsed.success) throw new RequestError(400, 'Invalid command fields.')
  return parsed.data
}

const server = createServer({ requestTimeout: 20000, headersTimeout: 10000 }, async (request, response) => {
  response.setHeader('Vary', 'Origin')
  const origin = request.headers.origin
  if (origin && origin !== appOrigin) return json(response, 403, { error: 'Web origin is not allowed.' })
  if (origin) response.setHeader('Access-Control-Allow-Origin', origin)
  if (request.url !== '/v1/economy') return json(response, 404, { error: 'Endpoint not found.' })
  if (request.method === 'OPTIONS') {
    response.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' })
    response.end()
    return
  }
  if (request.method !== 'POST') return json(response, 405, { error: 'Use POST.' })
  try {
    const token = /^Bearer ([\w.-]+)$/i.exec(request.headers.authorization ?? '')?.[1]
    if (!token) throw new RequestError(401, 'Sign in to access your estate.')
    const command = await readCommand(request)
    const identity = await auth.getUser(token)
    if (identity.error && (identity.error.status === undefined || identity.error.status >= 500)) {
      throw new RequestError(503, 'Account verification is temporarily unavailable.')
    }
    if (identity.error || !identity.data.user || identity.data.user.is_anonymous) {
      throw new RequestError(401, 'Your session could not be verified. Sign in again.')
    }
    json(response, 200, await runCommand(pool, identity.data.user.id, command))
  } catch (error) {
    if (error instanceof RequestError) return json(response, error.status, { error: error.message })
    console.error('Competitive command failed.', error instanceof Error ? error.name : 'Unknown error',
      error && typeof error === 'object' && 'code' in error ? error.code : undefined)
    json(response, 503, { error: 'The economy service is temporarily unavailable. Retry this request.' })
  }
})

server.listen(port, '127.0.0.1', () => console.log('Competitive economy listening on port %d.', port))
