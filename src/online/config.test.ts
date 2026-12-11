import { describe, expect, it } from 'vitest'
import { readOnlineConfig } from './config'

const anon = `header.${btoa('{"role":"anon"}').replace(/=+$/, '')}.signature`
const admin = `header.${btoa('{"role":"service_role"}').replace(/=+$/, '')}.signature`

describe('online browser configuration', () => {
  it('supports public publishable and legacy anon keys', () => {
    expect(readOnlineConfig('https://project.supabase.co', 'sb_publishable_public')).toEqual({
      url: 'https://project.supabase.co', key: 'sb_publishable_public',
    })
    expect(readOnlineConfig('http://127.0.0.1:54321/', anon)).toEqual({ url: 'http://127.0.0.1:54321', key: anon })
  })

  it.each([undefined, '', 'sb_secret_example', admin, '.malformed.'])('rejects missing, invalid and privileged keys (%s)', key => {
    expect(readOnlineConfig('https://project.supabase.co', key)).toBeNull()
  })

  it.each(['http://project.supabase.co', 'https://user@project.supabase.co', 'https://project.supabase.co?mode=x',
    'https://project.supabase.co/rest/v1', 'invalid'])('rejects unsupported endpoints (%s)', url => {
    expect(readOnlineConfig(url, anon)).toBeNull()
  })
})
