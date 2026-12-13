import type { IncomingMessage, ServerResponse } from 'node:http'
import { createClient } from '@supabase/supabase-js'
import { Pool } from 'pg'
import { readOnlineConfig, readServiceOrigin } from '../online/config'
import { commandSchema } from './command'
import { z } from 'zod'
import { visitBriefing } from './briefing'
import { loadRankings } from './rankings'
import { RequestError, runCommand } from './economy'

function json(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(data))
}

async function readJson(request: IncomingMessage & { body?: unknown }) {
  if ('body' in request) {
    try {
      const supplied = request.body
      if (supplied !== undefined) {
        const raw = typeof supplied === 'string' ? supplied : Buffer.isBuffer(supplied) ? supplied.toString('utf8') : JSON.stringify(supplied)
        if (Buffer.byteLength(raw) > 4096) throw new RequestError(413, 'Command is too large.')
        return JSON.parse(raw)
      }
    } catch (error) {
      if (error instanceof RequestError) throw error
      throw new RequestError(400, 'Invalid command JSON.')
    }
  }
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
  return body
}

const rankingSchema = z.strictObject({ worldId: z.uuid().transform(value => value.toLowerCase()) })

export function createCompetitiveHandler(env: NodeJS.ProcessEnv) {
  const authConfig = readOnlineConfig(env.SUPABASE_URL ?? env.VITE_SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY)
  const appOrigin = readServiceOrigin(env.COMPETITIVE_WEB_ORIGIN)
  const database = env.COMPETITIVE_DATABASE_URL
  const poolSize = Number(env.COMPETITIVE_POOL_SIZE ?? 10)
  const acceptsNew = env.COMPETITIVE_PROCUREMENT_ENABLED !== 'false'
  if (!authConfig || !appOrigin || !database || !Number.isInteger(poolSize) || poolSize < 1 || poolSize > 20) {
    throw new Error('Configure the database URL, Supabase URL and public key, origin and pool size. See ONLINE_SETUP.md.')
  }
  const auth = createClient(authConfig.url, authConfig.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).auth
  const pool = new Pool({ connectionString: database, max: poolSize, connectionTimeoutMillis: 5000, idleTimeoutMillis: 5000 })
  pool.on('error', () => console.error('Competitive PostgreSQL connection failed.'))

  return async (request: IncomingMessage, response: ServerResponse) => {
    response.setHeader('Vary', 'Origin')
    const origin = request.headers.origin
    if (origin && origin !== appOrigin) return json(response, 403, { error: 'Web origin is not allowed.' })
    if (origin) response.setHeader('Access-Control-Allow-Origin', origin)
    const path = request.url?.split('?')[0]?.replace(/^\/api\//, '/')
    if (path !== '/v1/economy' && path !== '/v1/rankings' && path !== '/v1/briefing') return json(response, 404, { error: 'Endpoint not found.' })
    if (request.method === 'OPTIONS') {
      response.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' })
      response.end()
      return
    }
    if (request.method !== 'POST') return json(response, 405, { error: 'Use POST.' })
    try {
      const token = /^Bearer ([\w.-]+)$/i.exec(request.headers.authorization ?? '')?.[1]
      if (!token) throw new RequestError(401, 'Sign in to access your world.')
      const body = await readJson(request)
      const command = path === '/v1/economy' ? commandSchema.safeParse(body) : null
      const world = path !== '/v1/economy' ? rankingSchema.safeParse(body) : null
      if (!command?.success && !world?.success) throw new RequestError(400, 'Invalid command fields.')
      const identity = await auth.getUser(token)
      if (identity.error && (identity.error.status === undefined || identity.error.status >= 500)) {
        throw new RequestError(503, 'Account verification is temporarily unavailable.')
      }
      if (identity.error || !identity.data.user || identity.data.user.is_anonymous) {
        throw new RequestError(401, 'Your session could not be verified. Sign in again.')
      }
      const actor = identity.data.user.id
      if (command?.success) return json(response, 200, await runCommand(pool, actor, command.data, acceptsNew))
      if (world?.success) {
        const { worldId } = world.data
        if (path === '/v1/rankings') return json(response, 200, await loadRankings(pool, actor, worldId))
        await runCommand(pool, actor, { worldId, requestId: worldId, action: null }, acceptsNew)
        return json(response, 200, await visitBriefing(pool, actor, worldId))
      }
    } catch (error) {
      if (error instanceof RequestError) return json(response, error.status, { error: error.message })
      console.error('Competitive request failed.', error instanceof Error ? error.name : 'Unknown error',
        error && typeof error === 'object' && 'code' in error ? error.code : undefined)
      json(response, 503, { error: 'The competitive service is temporarily unavailable. Retry this request.' })
    }
  }
}
