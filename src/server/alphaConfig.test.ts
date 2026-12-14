import { describe, expect, it } from 'vitest'
import { readAlphaConfig } from './alphaConfig'

const origin = 'https://alpha.example.com'
const auth = 'https://example.supabase.co'
const database = 'postgresql://empire_economy_login.example:placeholder@pooler.example.com:6543/postgres?sslmode=verify-full'
const hosted = { VERCEL: '1', PRIVATE_ALPHA: 'true', VITE_PRIVATE_ALPHA: 'true', VITE_COMPETITIVE_API_URL: 'same-origin' }

describe('private alpha runtime configuration', () => {
  it('requires consistent private flags, HTTPS and same-origin for Vercel', () => {
    expect(readAlphaConfig(hosted, origin, auth, database)).toMatchObject({ required: true })
    expect(() => readAlphaConfig({ ...hosted, PRIVATE_ALPHA: 'false' }, origin, auth, database)).toThrow(/private alpha/)
    expect(() => readAlphaConfig({ ...hosted, VITE_PRIVATE_ALPHA: undefined }, origin, auth, database)).toThrow(/private alpha/)
    expect(() => readAlphaConfig(hosted, 'http://localhost:5173', auth, database)).toThrow(/HTTPS/)
    expect(() => readAlphaConfig({}, origin, auth, database)).toThrow(/private alpha/)
  })

  it('refuses owner credentials, weakened TLS and contradictory TLS modes', () => {
    for (const insecure of [database.replace('empire_economy_login', 'postgres'), database.replace('verify-full', 'require'),
      database + '&sslmode=disable', database + '&ssl=false']) {
      expect(() => readAlphaConfig(hosted, origin, auth, insecure)).toThrow(/dedicated PostgreSQL login/)
    }
    const withCa = readAlphaConfig({ ...hosted, COMPETITIVE_DATABASE_CA: 'certificate' }, origin, auth, database)
    expect(withCa.ssl).toEqual({ rejectUnauthorized: true, ca: 'certificate' })
    expect(withCa.connectionString).not.toContain('sslmode')
  })
})
