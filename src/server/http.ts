import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createClient } from '@supabase/supabase-js'
import { Pool } from 'pg'
import { readOnlineConfig, readServiceOrigin } from '../online/config'
import { readAlphaConfig } from './alphaConfig'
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

const feedbackSchema = z.strictObject({
  requestId: z.uuid().transform(value => value.toLowerCase()),
  category: z.enum(['bug', 'feedback']),
  message: z.string().trim().min(12).max(2000).refine(value => !value.includes('\0')),
})
const accessSchema = z.strictObject({})
const endpoints = ['/v1/economy', '/v1/rankings', '/v1/briefing', '/v1/access', '/v1/feedback'] as const
type Endpoint = (typeof endpoints)[number]

function knownEndpoint(path: string | undefined): path is Endpoint {
  return endpoints.some(endpoint => endpoint === path)
}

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
    global: { fetch: (input, init) => fetch(input, { ...init,
      signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000),
    }) },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).auth
  const { required, ...connection } = readAlphaConfig(env, appOrigin, authConfig.url, database)
  const pool = new Pool({ ...connection, max: poolSize, connectionTimeoutMillis: 5000, idleTimeoutMillis: 5000 })
  pool.on('error', () => console.error('Competitive PostgreSQL connection failed.'))

  return async (request: IncomingMessage, response: ServerResponse) => {
    const started = performance.now()
    const requestId = randomUUID()
    const path = request.url?.split('?')[0]?.replace(/^\/api\//, '/')
    const route = knownEndpoint(path) ? path : 'unknown'
    response.once('finish', () => {
      const event = { event: 'competitive_request', requestId, route, status: response.statusCode,
        elapsedMs: Math.round(performance.now() - started) }
      if (event.status >= 500) console.error(JSON.stringify(event))
      else if (required && (event.status === 429 || event.elapsedMs >= 1000 || Math.random() < .05)) {
        console.info(JSON.stringify(event))
      }
    })
    response.setHeader('X-Request-Id', requestId)
    response.setHeader('Vary', 'Origin')
    const origin = request.headers.origin
    if (origin && origin !== appOrigin) return json(response, 403, { error: 'Web origin is not allowed.' })
    if (origin) {
      response.setHeader('Access-Control-Allow-Origin', origin)
      response.setHeader('Access-Control-Expose-Headers', 'X-Request-Id, Retry-After')
    }
    if (!knownEndpoint(path)) return json(response, 404, { error: 'Endpoint not found.' })
    if (request.method === 'OPTIONS') {
      response.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' })
      response.end()
      return
    }
    if (request.method !== 'POST') return json(response, 405, { error: 'Use POST.' })
    try {
      const token = /^Bearer ([\w.-]+)$/i.exec(request.headers.authorization ?? '')?.[1]
      if (!token || token.length > 8192) throw new RequestError(401, 'Sign in to access your world.')
      if (request.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
        throw new RequestError(415, 'Use application/json.')
      }
      const body = await readJson(request)
      const command = path === '/v1/economy' ? commandSchema.safeParse(body) : null
      const world = path === '/v1/rankings' || path === '/v1/briefing' ? rankingSchema.safeParse(body) : null
      const feedback = path === '/v1/feedback' ? feedbackSchema.safeParse(body) : null
      const access = path === '/v1/access' && accessSchema.safeParse(body).success
      if (!command?.success && !world?.success && !feedback?.success && !access) {
        throw new RequestError(400, 'Invalid command fields.')
      }
      const identity = await auth.getUser(token)
      if (identity.error && (identity.error.status === undefined || identity.error.status >= 500)) {
        throw new RequestError(503, 'Account verification is temporarily unavailable.')
      }
      if (identity.error || !identity.data.user || identity.data.user.is_anonymous || !identity.data.user.email_confirmed_at) {
        throw new RequestError(401, 'Your confirmed session could not be verified. Sign in again.')
      }
      const actor = identity.data.user.id
      const bucket = path === '/v1/economy' ? 'economy' : path === '/v1/feedback' ? 'feedback' : 'read'
      const admission = await pool.query<{ outcome: string }>(
        'select competitive_private.admit_alpha_request($1,$2,$3) as outcome', [actor, bucket, required],
      )
      const outcome = admission.rows[0]?.outcome
      if (outcome === 'maintenance') throw new RequestError(503, 'The private alpha is temporarily paused.')
      if (outcome === 'denied') throw new RequestError(403, 'This account is not approved for the private alpha.')
      if (outcome === 'limited') {
        response.setHeader('Retry-After', bucket === 'feedback' ? '3600' : '60')
        throw new RequestError(429, 'Request limit reached. Try again later.')
      }
      if (outcome !== 'allowed') throw new RequestError(503, 'Competitive access is not configured correctly.')
      if (access) return json(response, 200, { approved: true })
      if (feedback?.success) {
        const { requestId, category, message } = feedback.data
        const submitted = await pool.query<{ id: string | null }>(
          'select competitive_private.submit_alpha_feedback($1,$2,$3,$4) as id', [actor, requestId, category, message],
        )
        const id = submitted.rows[0]?.id
        if (!id) throw new RequestError(403, 'This account is not approved for the private alpha.')
        return json(response, 200, { id })
      }
      if (command?.success) return json(response, 200, await runCommand(pool, actor, command.data, acceptsNew))
      if (world?.success) {
        const { worldId } = world.data
        if (path === '/v1/rankings') return json(response, 200, await loadRankings(pool, actor, worldId))
        await runCommand(pool, actor, { worldId, requestId: worldId, action: null }, acceptsNew)
        return json(response, 200, await visitBriefing(pool, actor, worldId))
      }
    } catch (error) {
      if (error instanceof RequestError) return json(response, error.status, { error: error.message, requestId })
      if (path === '/v1/feedback' && error && typeof error === 'object' && 'code' in error && error.code === '23505') {
        return json(response, 409, { error: 'This reporting key was already used.', requestId })
      }
      json(response, 503, { error: 'The competitive service is temporarily unavailable. Retry this request.', requestId })
    }
  }
}
