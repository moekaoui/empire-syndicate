import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { env } from 'node:process'
import { URL } from 'node:url'
import { setTimeout } from 'node:timers/promises'
import { test } from 'node:test'
import { createClient } from '@supabase/supabase-js'

function readLocalStatus() {
  const status = spawnSync('npx', ['--no-install', 'supabase', 'status', '-o', 'json'], { encoding: 'utf8' })
  if (status.status !== 0) throw new Error('Start the local stack with npm run online:start before running online tests.')
  return JSON.parse(status.stdout)
}

function localEndpoint(value) {
  const url = new URL(value)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Integration tests require local services.')
  return url.origin
}

const status = env.SUPABASE_TEST_PUBLIC_KEY ? {} : readLocalStatus()
const api = localEndpoint(env.SUPABASE_TEST_URL ?? status.API_URL ?? 'http://127.0.0.1:54321')
const inbox = localEndpoint(env.SUPABASE_TEST_INBOX_URL ?? status.MAILPIT_URL ?? status.INBUCKET_URL ?? status.LOCAL_SMTP_URL ?? 'http://127.0.0.1:54324')
const key = env.SUPABASE_TEST_PUBLIC_KEY ?? status.PUBLISHABLE_KEY ?? status.ANON_KEY
const claim = key?.split('.')[1]
assert.ok(key?.startsWith('sb_publishable_') || (claim && JSON.parse(Buffer.from(claim, 'base64url')).role === 'anon'),
  'Local Supabase did not report a browser-safe public key.')

const tag = `es4a-${randomUUID().replaceAll('-', '').slice(0, 12)}`
const dbContainer = env.SUPABASE_TEST_DB_CONTAINER ?? 'supabase_db_empire-syndicate'
assert.match(dbContainer, /^[a-zA-Z0-9_.-]+$/, 'Supply a local Docker container name.')
const starterCash = 2_500_000
const starterPlots = ['central-works', 'east-terminal', 'iron-crossing', 'north-yard', 'south-basin']
const client = () => createClient(api, key, { auth: {
  persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
} })

// Local fixture control uses Docker's existing trust boundary, never a service-role key.
function sql(statement) {
  const args = ['exec', '-i', dbContainer, 'psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres']
  const result = spawnSync('docker', args, { input: statement, encoding: 'utf8' })
  assert.equal(result.status, 0, 'Local PostgreSQL fixture command failed. Check local Docker access.')
  return result.stdout.trim()
}

async function activate(email) {
  const search = new URL('/api/v1/search', inbox)
  search.searchParams.set('query', `to:${email}`)
  for (let attempt = 0; attempt < 50; attempt++) {
    const mailbox = await (await globalThis.fetch(search)).json()
    const id = mailbox.messages?.[0]?.ID
    if (id) {
      const message = await (await globalThis.fetch(new URL(`/api/v1/message/${id}`, inbox))).json()
      const link = (message.Text || message.HTML).match(/https?:\/\/[^\s"'<>]+\/auth\/v1\/verify\?[^\s"'<>]+/)?.[0]
      assert.ok(link, 'Local signup message did not contain a verification link.')
      const verificationUrl = new URL(link.replaceAll('&amp;', '&'))
      assert.equal(verificationUrl.origin, api, 'Verification must use the local gateway.')
      const response = await globalThis.fetch(verificationUrl, { redirect: 'manual' })
      assert.ok([302, 303].includes(response.status), 'Local Auth did not confirm the signup.')
      return
    }
    await setTimeout(150)
  }
  assert.fail('Signup confirmation did not appear in the local inbox.')
}

async function createAccount(index) {
  const email = `${tag}-${index}@example.com`
  const password = `A!${randomUUID()}!`
  const apiClient = client()
  const signup = await apiClient.auth.signUp({ email, password })
  assert.equal(signup.error?.code, undefined, 'Supabase signup failed.')
  assert.ok(signup.data.user)
  assert.equal(signup.data.session, null, 'Email confirmation should be required locally.')
  await activate(email)
  const login = await apiClient.auth.signInWithPassword({ email, password })
  assert.equal(login.error?.code, undefined, 'Supabase password sign-in failed.')
  assert.ok(login.data.session)
  const { data, error } = await apiClient.rpc('save_player_profile', { p_display_name: `Tester ${index}` })
  assert.equal(error?.code, undefined, 'Saving the authenticated profile failed.')
  assert.equal(data.id, login.data.user.id)
  return { id: data.id, api: apiClient }
}

async function createWorld(account, name, capacity) {
  const { data, error } = await account.api.rpc('create_world', { p_name: name, p_capacity: capacity }).single()
  assert.equal(error?.code, undefined, 'World initialization failed.')
  assert.match(data.invite_code, /^[a-f0-9]{32}$/)
  assert.match(data.world_id, /^[0-9a-f-]{36}$/)
  assert.ok(Date.parse(data.expires_at) > Date.now())
  return data
}

const join = (account, code) => account.api.rpc('join_world', { p_invite_code: code })

async function assertStarterEstate(account, worldId) {
  const [estate, plots] = await Promise.all([
    account.api.from('competitive_empires').select('*').eq('world_id', worldId).single(),
    account.api.from('competitive_plots').select('plot_key').eq('world_id', worldId).order('plot_key'),
  ])
  assert.equal(estate.error?.code, undefined)
  assert.equal(plots.error?.code, undefined)
  assert.equal(estate.data.player_id, account.id)
  assert.equal(estate.data.cash_cents, starterCash)
  assert.equal(estate.data.state_version, 0)
  assert.equal(estate.data.created_at, estate.data.settled_at)
  assert.deepEqual(plots.data.map(plot => plot.plot_key), starterPlots)
}

test('online foundation with real Auth, REST and PostgreSQL', { timeout: 180_000 }, async t => {
  t.after(() => {
    // The unique test email prefix scopes cleanup to just this run.
    sql(`begin;
      delete from public.worlds where owner_id in (select id from auth.users where email like '${tag}-%@example.com');
      delete from auth.users where email like '${tag}-%@example.com';
      commit;`)
  })
  const [host, member, outsider] = await Promise.all([0, 1, 2].map(createAccount))

  await t.test('isolates profiles and private worlds, creates independent starter empires', async () => {
    const changed = await host.api.rpc('save_player_profile', { p_display_name: '  Verified Host  ' })
    assert.equal(changed.data.display_name, 'Verified Host')
    assert.deepEqual((await member.api.from('player_profiles').select('id').eq('id', host.id)).data, [])
    const badCapacity = await host.api.rpc('create_world', { p_name: 'Invalid capacity', p_capacity: 21 })
    assert.equal(badCapacity.error?.code, '22023')
    const first = await createWorld(host, 'Shared industry', 4)
    const second = await createWorld(member, 'Member world', 1)
    for (const table of ['worlds', 'world_members', 'competitive_empires', 'competitive_plots']) {
      const field = table === 'worlds' ? 'id' : 'world_id'
      const hidden = await outsider.api.from(table).select('*').eq(field, first.world_id)
      assert.equal(hidden.error, null)
      assert.deepEqual(hidden.data, [], table)
    }
    assert.equal((await join(member, ` ${first.invite_code.toUpperCase()} `)).data, first.world_id)
    await assertStarterEstate(host, first.world_id)
    await assertStarterEstate(member, first.world_id)
    await assertStarterEstate(member, second.world_id)
    assert.deepEqual((await member.api.from('worlds').select('id')).data.map(row => row.id).sort(),
      [first.world_id, second.world_id].sort())
    assert.deepEqual((await host.api.from('competitive_empires').select('*').eq('player_id', member.id)).data, [])
    assert.deepEqual((await host.api.from('competitive_plots').select('*').eq('player_id', member.id)).data, [])
    assert.equal((await join(outsider, second.invite_code)).error?.code, 'P0001')
    assert.equal((await join(member, second.invite_code)).data, second.world_id)
    assert.equal((await member.api.from('world_members').select('*', { count: 'exact', head: true })
      .eq('world_id', first.world_id)).count, 2)
  })

  await t.test('rejects anonymity, external IDs, direct writes, and reward or save uploads', async () => {
    const world = await createWorld(host, 'Authority test', 2)
    assert.ok((await client().from('worlds').select('*')).error)
    assert.ok((await client().rpc('join_world', { p_invite_code: world.invite_code })).error)
    for (const operation of [
      host.api.from('competitive_empires').update({ cash_cents: 1 }).eq('world_id', world.world_id),
      host.api.from('world_members').insert({ world_id: world.world_id, player_id: outsider.id }),
      host.api.from('worlds').update({ capacity: 20 }).eq('id', world.world_id),
      host.api.from('competitive_plots').delete().eq('world_id', world.world_id),
      host.api.from('player_profiles').update({ display_name: 'Impersonated' }).eq('id', member.id),
    ]) assert.equal((await operation).error?.code, '42501')
    const injected = await host.api.rpc('create_world', { p_name: 'Imported', p_capacity: 2, p_cash_cents: 99_000_000 })
    assert.ok(injected.error)
    assert.ok((await host.api.schema('competitive_private').from('opening_order_claims').select('*')).error)
    const privileges = sql(`
      select (
        has_table_privilege('authenticated', 'competitive_private.opening_order_claims', 'insert')
        or has_table_privilege('authenticated', 'competitive_private.world_invites', 'select')
        or has_table_privilege('authenticated', 'competitive_private.action_receipts', 'insert')
        or has_function_privilege('authenticated', 'competitive_private.initialize_member(uuid,uuid)', 'execute')
      )::int;
    `)
    assert.equal(privileges, '0')
    await assertStarterEstate(host, world.world_id)

    // Verify the reserved ledger constraints as the trusted writer that 4B will use.
    sql(`begin;
      insert into competitive_private.opening_order_claims (world_id, player_id, slot, product, eligible_units, award_cents)
      values ('${world.world_id}', '${host.id}', 1, 'logs', 24, 150000);
      do $$
      begin
        begin
          insert into competitive_private.opening_order_claims
          values ('${world.world_id}', '${host.id}', 2, 'logs', 24, 150000, now());
          raise exception 'Duplicate product was accepted';
        exception when unique_violation then null;
        end;
        begin
          insert into competitive_private.opening_order_claims
          values ('${world.world_id}', '${host.id}', 4, 'coal', 24, 150000, now());
          raise exception 'Fourth opening award was accepted';
        exception when check_violation then null;
        end;
      end
      $$;
      rollback;`)
  })

  await t.test('expires and regenerates opaque invitation codes only for the owner', async () => {
    const world = await createWorld(host, 'Invitation test', 4)
    assert.equal((await join(member, world.invite_code)).data, world.world_id)
    for (const other of [member, outsider]) {
      const forbidden = await other.api.rpc('regenerate_world_invite', { p_world_id: world.world_id })
      assert.equal(forbidden.error?.code, '42501')
    }
    const rotated = await host.api.rpc('regenerate_world_invite', { p_world_id: world.world_id }).single()
    assert.equal(rotated.error?.code, undefined)
    assert.notEqual(rotated.data.invite_code, world.invite_code)
    assert.equal((await join(outsider, world.invite_code)).error?.code, '22023')
    const digest = sql(`select octet_length(code_digest) from competitive_private.world_invites where world_id = '${world.world_id}';`)
    assert.equal(digest, '32')
    sql(`update competitive_private.world_invites set expires_at = clock_timestamp() - interval '1 second' where world_id = '${world.world_id}';`)
    assert.equal((await join(outsider, rotated.data.invite_code)).error?.code, '22023')
    const fresh = await host.api.rpc('regenerate_world_invite', { p_world_id: world.world_id }).single()
    assert.equal((await join(outsider, fresh.data.invite_code)).data, world.world_id)
  })

  await t.test('serializes concurrent replays and racing joins under the 20-player capacity', async () => {
    const replay = await createWorld(host, 'Replay test', 2)
    const duplicated = await Promise.all(Array.from({ length: 4 }, () => join(member, replay.invite_code)))
    assert.ok(duplicated.every(result => result.data === replay.world_id))
    assert.equal((await host.api.from('world_members').select('*', { count: 'exact', head: true })
      .eq('world_id', replay.world_id)).count, 2)
    await assertStarterEstate(member, replay.world_id)

    const accounts = [member, outsider]
    for (let start = 3; start < 22; start += 4) {
      accounts.push(...await Promise.all(Array.from({ length: Math.min(4, 22 - start) },
        (_, i) => createAccount(start + i))))
    }
    const crowded = await createWorld(host, 'Capacity test', 20)
    const attempts = await Promise.all(accounts.map(account => join(account, crowded.invite_code)))
    assert.equal(attempts.filter(result => result.data === crowded.world_id).length, 19)
    assert.equal(attempts.filter(result => result.error?.message === 'This world is full.').length, 2)
    const counts = sql(`select
      (select count(*) from public.world_members where world_id = '${crowded.world_id}') || ':' ||
      (select count(*) from public.competitive_empires where world_id = '${crowded.world_id}') || ':' ||
      (select count(*) from public.competitive_plots where world_id = '${crowded.world_id}');`)
    assert.equal(counts, '20:20:100')
  })

  await t.test('logs out the current client session', async () => {
    assert.ok((await member.api.auth.getSession()).data.session)
    const logout = await member.api.auth.signOut({ scope: 'local' })
    assert.equal(logout.error?.code, undefined)
    assert.equal((await member.api.auth.getSession()).data.session, null)
    assert.ok((await member.api.from('worlds').select('*')).error)
  })
})
