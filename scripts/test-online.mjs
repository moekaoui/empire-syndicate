import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { performance } from 'node:perf_hooks'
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

const economyAddress = env.COMPETITIVE_TEST_URL && localEndpoint(env.COMPETITIVE_TEST_URL)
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
  return { id: data.id, api: apiClient, token: login.data.session.access_token, email, password }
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
  let fullWorld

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
    fullWorld = {
      id: crowded.world_id,
      invitation: crowded.invite_code,
      members: [host, ...accounts.filter((_, index) => attempts[index].data === crowded.world_id)],
      excluded: accounts.find((_, index) => attempts[index].error),
    }
    assert.equal(attempts.filter(result => result.data === crowded.world_id).length, 19)
    assert.equal(attempts.filter(result => result.error?.message === 'This world is full.').length, 2)
    const counts = sql(`select
      (select count(*) from public.world_members where world_id = '${crowded.world_id}') || ':' ||
      (select count(*) from public.competitive_empires where world_id = '${crowded.world_id}') || ':' ||
      (select count(*) from public.competitive_plots where world_id = '${crowded.world_id}');`)
    assert.equal(counts, '20:20:100')
  })

  if (economyAddress) {
    async function command(account, worldId, action = null, requestId = randomUUID(), extra = {}) {
      const response = await globalThis.fetch(`${economyAddress}/v1/economy`, {
        method: 'POST',
        headers: { ...(account && { Authorization: `Bearer ${account.token}` }), 'Content-Type': 'application/json' },
        body: JSON.stringify({ worldId, requestId, action, ...extra }),
      })
      return { status: response.status, body: await response.json() }
    }

    const dig = (world, account) => `world_id = '${world}' and player_id = '${account.id}'`
    function fixture(world, account, snapshot) {
      const where = dig(world, account)
      const json = JSON.stringify(snapshot).replaceAll("'", "''")
      sql(`begin;
        update public.competitive_empires set settled_at = to_timestamp(${snapshot.settledAt} / 1000.0),
          cash_cents = ${snapshot.cashCents} where ${where};
        update competitive_private.economy_states set snapshot = '${json}'::jsonb where ${where};
        commit;`)
    }
    async function execute(account, world, action, requestId) {
      const result = await command(account, world, action, requestId)
      assert.equal(result.status, 200, result.body.error)
      return result.body
    }

    await t.test('authenticates commands, enforces estate ownership and denies direct private access', async () => {
      const a = await createWorld(host, 'Economy security', 3)
      const b = await createWorld(host, 'Economy second world', 1)
      assert.equal((await join(member, a.invite_code)).data, a.world_id)
      assert.equal((await command(null, a.world_id)).status, 401)
      assert.equal((await command({ token: 'not.a.token' }, a.world_id)).status, 401)
      assert.equal((await command(outsider, a.world_id)).status, 403)
      assert.equal((await command(member, b.world_id)).status, 403)
      for (const extra of [{ playerId: host.id }, { now: 0 }, { cashCents: 10_000_000 }, { price: 1 }, { netWorth: 2 }]) {
        assert.equal((await command(member, a.world_id, null, randomUUID(), extra)).status, 400)
      }
      assert.equal((await command(member, a.world_id, { kind: 'buy', resource: 'logs', quantity: 1, price: 1 })).status, 400)
      const actor = await execute(member, a.world_id, { kind: 'buy', resource: 'logs', quantity: 1 })
      assert.equal(actor.empire.inventory.logs, 1)
      assert.equal((await execute(host, a.world_id)).empire.inventory.logs, 0)
      assert.equal((await execute(host, b.world_id)).empire.inventory.logs, 0)
      assert.equal(actor.empire.management.marketSeed, (await execute(host, a.world_id)).empire.management.marketSeed)
      assert.equal(sql(`select (
        has_table_privilege('authenticated', 'competitive_private.economy_states', 'select') or
        has_function_privilege('authenticated', 'competitive_private.lock_economy(uuid,uuid,uuid)', 'execute') or
        has_function_privilege('anon', 'competitive_private.commit_economy(uuid,uuid,bigint,jsonb,bigint,text[],jsonb,uuid,bytea,jsonb)', 'execute') or
        has_table_privilege('competitive_engine', 'public.competitive_empires', 'update') or
        has_table_privilege('competitive_engine', 'competitive_private.economy_states', 'select')
      )::int;`), '0')
      assert.equal((await host.api.from('competitive_empires').update({ net_worth_cents: 999 }).eq('world_id', a.world_id)).error.code, '42501')
    })

    await t.test('serializes purchases and construction and binds replayed IDs to one canonical payload', async () => {
      const world = (await createWorld(host, 'Economy race', 1)).world_id
      const starting = (await execute(host, world)).empire
      fixture(world, host, { ...starting, cashCents: 950_000 })
      const buy = { kind: 'buy', resource: 'steel', quantity: 100 }
      const requests = await Promise.all([execute(host, world, buy), execute(host, world, buy)])
      assert.equal(requests.filter(result => !result.error).length, 1)
      assert.equal(requests.filter(result => result.error).length, 1)
      const id = randomUUID()
      const a = { kind: 'construct', plot: 'north-yard', business: 'logging' }
      const duplicate = await Promise.all([execute(host, world, a, id), execute(host, world,
        { business: 'logging', plot: 'north-yard', kind: 'construct' }, id)])
      assert.deepEqual(duplicate[0], duplicate[1])
      assert.ok(duplicate[0].error, 'The estate spent its budget on steel before construction.')
      assert.equal((await command(host, world, { ...a, business: 'farm' }, id)).status, 409)
      const rich = (await createWorld(host, 'Construction race', 1)).world_id
      const builds = await Promise.all([execute(host, rich, a), execute(host, rich, { ...a, business: 'farm' })])
      assert.equal(builds.filter(result => !result.error).length, 1)
      assert.equal(Object.keys((await execute(host, rich)).empire.buildings).length, 1)
      assert.equal(sql(`select count(*) from competitive_private.financial_events where ${dig(rich, host)} and kind = 'capital';`), '1')
    })

    await t.test('settles offline once and atomically credits only real, unique opening orders', async () => {
      const world = (await createWorld(host, 'Offline and orders', 1)).world_id
      const bought = await execute(host, world, { kind: 'buy', resource: 'logs', quantity: 24 })
      const resale = await execute(host, world, { kind: 'sell', resource: 'logs', quantity: 24 })
      assert.ok(resale.empire.cashCents < bought.empire.cashCents + 150_000)
      assert.deepEqual(resale.empire.management.openingOrders, {})
      const build = await execute(host, world, { kind: 'construct', plot: 'central-works', business: 'logging' })
      const state = build.empire
      state.settledAt = build.now - 3 * 86_400_000
      state.buildings['central-works'].nextCycleAt = state.settledAt + 90_000
      fixture(world, host, state)
      const settled = await Promise.all(Array.from({ length: 3 }, () => execute(host, world)))
      const completed = settled.find(result => result.offline)
      assert.equal(settled.filter(result => result.offline).length, 1)
      assert.equal(completed.offline.capped, true)
      assert.equal(completed.offline.produced + completed.offline.skipped, 960)
      assert.ok(completed.empire.inventory.logs >= 48)
      const sell = { kind: 'sell', resource: 'logs', quantity: 24 }
      const id = randomUUID()
      const results = await Promise.all([execute(host, world, sell, id), execute(host, world, sell, id), execute(host, world, sell)])
      assert.ok(results.every(result => result.empire.management.openingOrders.logs === 24))
      const final = await execute(host, world)
      assert.equal(final.empire.inventory.logs, completed.empire.inventory.logs - 48)
      assert.equal(sql(`select count(*) from competitive_private.opening_order_claims where ${dig(world, host)};`), '1')
      assert.equal(sql(`select sum(amount_cents) from competitive_private.financial_events where ${dig(world, host)} and kind = 'opening-order';`), '150000')

      const borrow = { kind: 'borrow', amount: 300_000, term: 3 }
      const loans = await Promise.all([execute(host, world, borrow), execute(host, world, borrow)])
      assert.equal(loans.filter(result => !result.error).length, 1)
      const loaned = (await execute(host, world)).empire
      loaned.cashCents = 0
      loaned.inventory.logs = 0
      loaned.settledAt -= 4 * 86_400_000
      loaned.management.loan.nextDueAt = loaned.settledAt + 86_400_000
      delete loaned.buildings['central-works']
      fixture(world, host, loaned)
      const recoveries = await Promise.all([execute(host, world, { kind: 'recover' }), execute(host, world, { kind: 'recover' })])
      assert.equal(recoveries.filter(result => !result.error).length, 1)
      const recovered = (await execute(host, world)).empire
      assert.equal(recovered.cashCents, 800_000)
      assert.equal(recovered.management.loan, null)
      assert.equal(recovered.management.openingOrders.logs, 24)
      assert.equal(sql(`select count(*) from competitive_private.opening_order_claims where ${dig(world, host)};`), '1')
      await execute(host, world, borrow)
      const repaid = await execute(host, world, { kind: 'repay', full: true })
      assert.equal(repaid.empire.cashCents, 794_000, 'Looping borrow and repayment incurs the origination fee.')
      sql(`do $$
      declare estate jsonb;
      begin
        estate := competitive_private.lock_economy('${host.id}', '${world}', null);
        begin
          perform competitive_private.commit_economy('${host.id}', '${world}', (estate->>'revision')::bigint,
            jsonb_set(estate->'snapshot', '{cashCents}', '944000'),
            944000, array['north-yard', 'iron-crossing', 'central-works', 'east-terminal', 'south-basin'],
            jsonb_build_array(jsonb_build_object('at', (estate->>'now')::bigint, 'kind', 'opening-order',
              'amount', 150000, 'description', 'Duplicate fixture')), null, null, null);
          raise exception 'Duplicate credit committed';
        exception when check_violation then null;
        end;
      end $$;`)
      assert.equal((await execute(host, world)).empire.cashCents, 794_000)

    })
    await t.test('ranks 20 authenticated players at one cutoff without settling their saved estates', async context => {
      const { id: world, members, excluded } = fullWorld
      assert.equal(members.length, 20)
      const hostBefore = await execute(host, world)
      async function standings(account, worldId = world, extra = {}) {
        const response = await globalThis.fetch(`${economyAddress}/v1/rankings`, {
          method: 'POST',
          headers: { ...(account && { Authorization: `Bearer ${account.token}` }), 'Content-Type': 'application/json' },
          body: JSON.stringify({ worldId, ...extra }),
        })
        return { status: response.status, body: await response.json() }
      }
      const bench = async actions => {
        const start = performance.now()
        const results = await Promise.all(actions.map(async ([account, order]) => {
          const beginning = performance.now()
          const result = await execute(account, world, order)
          assert.equal(result.error, undefined)
          return { result, duration: performance.now() - beginning }
        }))
        const elapsed = performance.now() - start
        const latencies = results.map(result => result.duration).sort((a, b) => a - b)
        return { results, elapsed, p95: latencies[Math.ceil(latencies.length * 0.95) - 1] }
      }
      assert.equal((await standings(null)).status, 401)
      assert.equal((await standings(excluded)).status, 403)
      assert.equal((await standings(host, world, { timestamp: 0 })).status, 400)
      const secret = env.SUPABASE_TEST_JWT_SECRET
      if (secret) {
        const [header, payload] = host.token.split('.')
        const jwt = JSON.parse(Buffer.from(payload, 'base64url'))
        assert.equal(JSON.parse(Buffer.from(header, 'base64url')).alg, 'HS256')
        jwt.exp = Math.floor(Date.now() / 1000) - 120
        const signingInput = `${header}.${Buffer.from(JSON.stringify(jwt)).toString('base64url')}`
        const token = `${signingInput}.${createHmac('sha256', secret).update(signingInput).digest('base64url')}`
        assert.equal((await standings({ token })).status, 401)
        assert.equal((await command({ token }, world)).status, 401)
      }

      const buys = await bench(members.map(account => [account, { kind: 'buy', quantity: 1, resource: 'logs' }]))
      const priceEpochs = new Map()
      for (const { result } of buys.results) {
        const epoch = Math.floor(result.now / 300_000)
        const price = starterCash - result.empire.cashCents
        if (priceEpochs.has(epoch)) assert.equal(price, priceEpochs.get(epoch))
        priceEpochs.set(epoch, price)
        assert.equal(result.empire.management.marketSeed, hostBefore.empire.management.marketSeed)
      }
      const builds = await bench(members.map((account, index) => [account, {
        kind: 'construct', plot: 'north-yard', business: index % 2 ? 'farm' : 'logging',
      }]))
      context.diagnostic(`20 simultaneous purchases: ${buys.elapsed.toFixed(1)} ms total, ${buys.p95.toFixed(1)} ms p95`)
      context.diagnostic(`20 simultaneous builds: ${builds.elapsed.toFixed(1)} ms total, ${builds.p95.toFixed(1)} ms p95`)

      const otherDevice = client()
      const login = await otherDevice.auth.signInWithPassword({ email: host.email, password: host.password })
      assert.ok(login.data.session)
      const device = await execute({ token: login.data.session.access_token }, world)
      assert.equal(device.revision, builds.results[0].result.revision)
      assert.deepEqual(device.empire, builds.results[0].result.empire)

      const inactive = members[1]
      const inactiveEstate = builds.results[1].result.empire
      inactiveEstate.settledAt -= 3 * 86_400_000
      inactiveEstate.buildings['north-yard'].nextCycleAt = inactiveEstate.settledAt + 90_000
      inactiveEstate.finance.revenue = 500_000
      fixture(world, inactive, inactiveEstate)
      const inactiveRevision = builds.results[1].result.revision

      const begin = performance.now()
      const { status, body: cold } = await standings(host)
      const coldMs = performance.now() - begin
      assert.equal(status, 200, cold.error)
      assert.equal(cold.players.length, 20)
      assert.equal(cold.capacity, 20)
      assert.equal(cold.history.length, 1)
      assert.equal(cold.history[0].at, cold.calculatedAt)
      const inactiveRank = cold.players.find(row => row.playerId === inactive.id)
      assert.equal(inactiveRank.ranks.revenue, 1)
      assert.equal(inactiveRank.revenue, 500_000)
      assert.equal(inactiveRank.size, 1)
      assert.notEqual(inactiveRank.netWorth, builds.results[1].result.netWorth)
      assert.ok(cold.players.every(row => Object.keys(row).sort().join() ===
        'displayName,empireName,host,netWorth,playerId,plots,profit,ranks,revenue,size'))
      const startedWarm = performance.now()
      const warm = await Promise.all(members.map(account => standings(account)))
      const warmMs = performance.now() - startedWarm
      assert.ok(warm.every(result => result.status === 200 && result.body.calculatedAt === cold.calculatedAt))
      assert.deepEqual(warm[1].body.players, cold.players)
      assert.equal(warm[1].body.history[0].revenue, inactiveRank.revenue)
      assert.equal(cold.history[0].revenue, 0)
      const where = dig(world, inactive)
      assert.equal(sql(`select state_version from public.competitive_empires where ${where};`), inactiveRevision)
      const settled = await execute(inactive, world)
      assert.equal(settled.offline.produced + settled.offline.skipped, 960)
      assert.equal(settled.offline.capped, true)
      assert.equal(settled.empire.finance.revenue, inactiveRank.revenue)
      assert.ok(coldMs < 5000 && warmMs < 5000)
      context.diagnostic(`20-member ranking with offline catch-up preview: ${coldMs.toFixed(1)} ms cold, ${warmMs.toFixed(1)} ms for 20 concurrent cached reads`)

      sql(`begin;
        update competitive_private.world_rankings set calculated_at = clock_timestamp() - interval '61 seconds' where world_id = '${world}';
        insert into competitive_private.rank_history
          (world_id, player_id, sample_day, calculated_at, net_worth, operating_profit, revenue)
        values ('${world}', '${host.id}', (clock_timestamp() at time zone 'UTC')::date - 1,
          clock_timestamp() - interval '1 day', 2500000, 0, 0);
        commit;`)
      const mixedStart = performance.now()
      const [orders, during] = await Promise.all([
        bench(members.map(account => [account, { kind: 'buy', quantity: 1, resource: 'coal' }])),
        Promise.all(members.slice(0, 5).map(account => standings(account))),
      ])
      const mixed = performance.now() - mixedStart
      const rebuilt = during[0].body
      assert.ok(rebuilt.calculatedAt > cold.calculatedAt)
      assert.ok(during.every(result => result.status === 200 && result.body.calculatedAt === rebuilt.calculatedAt))
      assert.deepEqual(during.map(result => result.body.history.length), [2, 1, 1, 1, 1])
      assert.ok(orders.results.every(({ result }) => result.empire.inventory.coal === 1))
      assert.ok(mixed < 5000)
      context.diagnostic(`20 purchases and 5 concurrent rank reads after cache expiry: ${mixed.toFixed(1)} ms total, ${orders.p95.toFixed(1)} ms action p95`)

      const memberClient = inactive.api
      assert.equal((await memberClient.rpc('update_world_settings', { p_world_id: world, p_name: 'Steal', p_capacity: 20 })).error.code, '42501')
      assert.equal((await memberClient.rpc('revoke_world_invite', { p_world_id: world })).error.code, '42501')
      assert.equal((await host.api.rpc('update_world_settings', { p_world_id: world, p_name: 'Full', p_capacity: 19 })).error.code, '22023')
      assert.equal((await host.api.rpc('update_world_settings', { p_world_id: world, p_name: 'Full world renamed', p_capacity: 20 })).error, null)
      assert.equal((await standings(inactive)).body.worldName, 'Full world renamed')
      assert.equal((await host.api.rpc('revoke_world_invite', { p_world_id: world })).error, null)
      assert.equal((await join(inactive, fullWorld.invitation)).error.code, '22023')
      assert.equal((await standings(inactive)).status, 200)
      assert.equal(sql(`select (
        has_table_privilege('authenticated', 'competitive_private.rank_history', 'select') or
        has_function_privilege('authenticated', 'competitive_private.lock_rankings(uuid,uuid)', 'execute') or
        has_function_privilege('authenticated', 'competitive_private.store_rankings(uuid,uuid,bigint,jsonb)', 'execute') or
        has_table_privilege('competitive_engine', 'competitive_private.rank_history', 'insert')
      )::int;`), '0')
    })

    await t.test('shares real event timing, settles historical grid rates and protects visit finance', async () => {
      const shared = await createWorld(host, 'Living Economy', 2)
      const world = shared.world_id
      assert.equal((await join(member, shared.invite_code)).data, world)
      // The fixed test seed selects an unannounced ten-hour crisis in slot zero.
      const syntheticSeed = 'ad39349a-0340-452e-81f3-000000000027'
      sql(`update competitive_private.world_markets
        set event_secret = '${syntheticSeed}', starts_at = to_timestamp(floor(extract(epoch from clock_timestamp()) / 300) * 300 - 192 * 300)
        where world_id = '${world}';`)
      const records = await Promise.all([execute(host, world), execute(member, world)])
      assert.equal(records[0].market.enabled, true)
      assert.deepEqual(records[0].market.events, records[1].market.events)
      const crisis = records[0].market.events.find(event => event.kind === 'energyCrisis')
      assert.ok(crisis && crisis.announcedAt === crisis.beginsAt)
      assert.ok(crisis.beginsAt <= records[0].now && crisis.endsAt > records[1].now)
      assert.ok(records.every(value => value.market.events.every(event => event.announcedAt <= value.now)))
      assert.ok(records.every(value => !JSON.stringify(value).includes(syntheticSeed)))
      assert.equal((await command(outsider, world)).status, 403)
      assert.equal((await command(host, world, null, randomUUID(), { eventSecret: syntheticSeed })).status, 400)
      const control = (await createWorld(host, 'Independent calendar', 1)).world_id
      assert.deepEqual((await execute(host, control)).market.events, [])

      const built = await execute(host, world, { kind: 'construct', plot: 'north-yard', business: 'logging' })
      const historical = built.empire
      const cursor = crisis.beginsAt - 45 * 60_000
      historical.settledAt = cursor
      historical.buildings['north-yard'].nextCycleAt = cursor + 90_000
      fixture(world, host, historical)
      const settled = await execute(host, world)
      const seed = settled.empire.management.marketSeed
      let expectedGrid = 0
      for (let at = cursor + 90_000; at <= settled.now; at += 90_000) {
        const epoch = Math.floor(at / 300_000)
        const hash = Math.imul(epoch ^ Math.imul(seed, 0x27d4eb2d) ^ (8 * 0x9e3779b9), 0x85ebca6b)
        const change = ((hash ^ hash >>> 16) >>> 0) % 13 - 6
        const multiplier = at >= crisis.beginsAt && at < crisis.endsAt ? 113 : 100
        expectedGrid += Math.ceil(2600 * (100 + change) * multiplier * 106 / 1_000_000)
      }
      assert.equal(settled.empire.finance.electricity, expectedGrid)

      const briefing = async account => {
        const response = await globalThis.fetch(`${economyAddress}/v1/briefing`, {
          method: 'POST', headers: { Authorization: `Bearer ${account.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ worldId: world }),
        })
        return { status: response.status, body: await response.json() }
      }
      assert.equal((await briefing(outsider)).status, 403)
      const first = await briefing(host)
      assert.equal(first.status, 200, first.body.error)
      assert.equal(first.body.earnings, 0)
      assert.equal(first.body.expenses, starterCash -
        Number(sql(`select cash_cents from public.competitive_empires where ${dig(world, host)};`)))
      assert.equal((await briefing(member)).body.expenses, 0)
      const sold = await execute(host, world, { kind: 'sell', resource: 'logs', quantity: 24 })
      assert.ok(sold.empire.finance.revenue > 0)
      assert.deepEqual((await briefing(host)).body, first.body)
      sql(`update competitive_private.estate_visits set last_visit_at = last_visit_at - interval '31 minutes'
        where ${dig(world, host)};`)
      const returning = await briefing(host)
      assert.equal(returning.body.earnings, sold.empire.finance.revenue + 150_000)
      assert.equal(returning.body.expenses, sold.empire.finance.freight)
      assert.equal(sql(`select (
        has_table_privilege('authenticated','competitive_private.world_markets','select') or
        has_table_privilege('authenticated','competitive_private.estate_visits','select') or
        has_function_privilege('authenticated','competitive_private.read_world_market(uuid,uuid)','execute') or
        has_function_privilege('authenticated','competitive_private.visit_briefing(uuid,uuid)','execute')
      )::int;`), '0')
    })

    await t.test('settles contracts atomically and isolates reserved and NPC-purchased goods', async () => {
      const world = (await createWorld(host, 'Procurement warehouse', 1)).world_id
      const built = await execute(host, world, { kind: 'construct', plot: 'north-yard', business: 'logging' })
      const offer = built.procurement.offers.find(row => row.id.endsWith('-logs'))
      assert.ok(offer)
      const offerId = offer.id
      const accepted = await Promise.all([
        execute(host, world, { kind: 'contract-accept', offerId }),
        execute(host, world, { kind: 'contract-accept', offerId }),
      ])
      assert.equal(accepted.filter(row => !row.error).length, 1)
      assert.equal(accepted.filter(row => row.error).length, 1)
      assert.ok((await execute(host, world, { kind: 'buy', resource: 'logs', quantity: 50 })).empire.inventory.logs >= 50)
      const reserve = { kind: 'contract-reserve', offerId, quantity: offer.units }
      assert.match((await execute(host, world, reserve)).error, /own sites/)
      const state = (await execute(host, world)).empire
      state.buildings['north-yard'].paused = true
      state.inventory.logs += offer.units
      state.management.origin.logs = { 'north-yard': offer.units }
      fixture(world, host, state)
      assert.equal((await execute(host, world, reserve)).empire.inventory.logs, 50)
      assert.ok((await execute(host, world, { kind: 'sell', resource: 'logs', quantity: 51 })).error)
      assert.equal((await execute(host, world, { kind: 'contract-deliver', offerId, quantity: 8 })).empire.finance.revenue, 0)
      const shipment = { kind: 'contract-deliver', offerId, quantity: offer.units - 8 }
      const receipt = randomUUID()
      const paid = await Promise.all([execute(host, world, shipment, receipt), execute(host, world, shipment, receipt)])
      assert.deepEqual(paid[0], paid[1])
      assert.equal(paid[0].empire.finance.revenue, offer.unitCents * offer.units)
      assert.equal(paid[0].empire.management.procurement.reputation, 2)
      assert.ok((await execute(host, world, shipment)).error)
      assert.equal(sql(`select count(*) from competitive_private.financial_events
        where ${dig(world, host)} and kind = 'trade' and amount_cents > 0;`), '1')
      assert.equal((await command(outsider, world, { kind: 'contract-accept', offerId })).status, 403)
      assert.equal((await command(host, world, { kind: 'contract-deliver', offerId, quantity: 1, dueAt: 0 })).status, 400)
    })

    await t.test('keeps sealed prices private, applies one award and refunds the unsuccessful bid', async () => {
      const world = await createWorld(host, 'Procurement tender race', 2)
      assert.equal((await join(member, world.invite_code)).data, world.world_id)
      const id = world.world_id
      const offer = (await execute(host, id)).procurement.offers.find(row => row.kind === 'tender')
      const producers = { lumber: 'sawmill', steel: 'steelMill', food: 'foodPlant', energy: 'powerPlant', ironOre: 'ironMine', coal: 'coalMine' }
      for (const bidder of [host, member]) {
        assert.equal((await execute(bidder, id, { kind: 'construct', plot: 'north-yard', business: producers[offer.resource] })).error, undefined)
      }
      const low = offer.minimumBid + 3
      const high = offer.minimumBid + 7
      const bid = unitCents => ({ kind: 'contract-bid', offerId: offer.id, unitCents })
      assert.match((await execute(member, id, bid(1))).error, /bid range/)
      const [first, second] = await Promise.all([execute(host, id, bid(high)), execute(member, id, bid(low))])
      assert.equal(first.empire.management.procurement.pending.unitCents, high)
      assert.equal(second.empire.management.procurement.pending.unitCents, low)
      assert.equal(first.empire.management.procurement.active, undefined)
      assert.equal(second.empire.management.procurement.active, undefined)
      assert.equal(first.procurement.tenderOutcome, undefined)
      assert.equal(second.procurement.tenderOutcome, undefined)
      assert.equal(sql(`select (
        has_table_privilege('authenticated', 'competitive_private.sealed_bids', 'select') or
        has_table_privilege('competitive_engine', 'competitive_private.sealed_bids', 'select') or
        has_function_privilege('authenticated', 'competitive_private.resolve_sealed_tender(uuid,uuid,bigint)', 'execute')
      )::int;`), '0')
      assert.match((await execute(host, id, bid(low))).error, /one procurement/)
      const cutoff = Date.now() - 60_000
      sql(`update competitive_private.tender_rounds set closes_at = to_timestamp(${cutoff}/1000.0)
        where world_id = '${id}' and round_number = ${offer.round};`)
      for (const [account, prior] of [[host, first], [member, second]]) {
        const state = prior.empire
        state.buildings['north-yard'].paused = true
        state.management.procurement.pending.offer.closesAt = cutoff
        fixture(id, account, state)
      }
      const [lost, winner] = await Promise.all([execute(host, id), execute(member, id)])
      assert.equal(lost.empire.cashCents, first.empire.cashCents + first.empire.management.procurement.pending.bond)
      assert.equal(winner.empire.management.procurement.active.unitCents, low)
      assert.equal(winner.empire.management.procurement.active.opensAt, cutoff)
      assert.equal((await execute(host, id)).empire.cashCents, lost.empire.cashCents)
      assert.equal(sql(`select winner from competitive_private.tender_rounds where world_id = '${id}';`), member.id)
    })

    await t.test('breaks equal sealed prices by reputation and equal reputations by the private deterministic draw', async () => {
      const world = await createWorld(host, 'Procurement ties', 3)
      const id = world.world_id
      for (const bidder of [member, outsider]) assert.equal((await join(bidder, world.invite_code)).data, id)
      const offer = (await execute(host, id)).procurement.offers.find(row => row.kind === 'tender')
      const producers = { lumber: 'sawmill', steel: 'steelMill', food: 'foodPlant', energy: 'powerPlant', ironOre: 'ironMine', coal: 'coalMine' }
      for (const [index, bidder] of [host, member, outsider].entries()) {
        const { empire } = await execute(bidder, id, { kind: 'construct', plot: 'north-yard', business: producers[offer.resource] })
        empire.management.procurement = { reputation: index ? 5 : 1, completed: 0, defaults: 0, forfeited: 0, usedRound: -1 }
        fixture(id, bidder, empire)
      }
      const bid = { kind: 'contract-bid', offerId: offer.id, unitCents: offer.unitCents }
      const participants = [host, member, outsider]
      const bids = await Promise.all(participants.map(bidder => execute(bidder, id, bid)))
      assert.ok(bids.every(row => row.empire.management.procurement.pending))
      const tie = sql(`select player_id from competitive_private.sealed_bids
        where world_id = '${id}' and reputation = 5 order by tie_key, player_id limit 1;`)
      const cutoff = Date.now() - 60_000
      sql(`update competitive_private.tender_rounds set closes_at = to_timestamp(${cutoff}/1000.0) where world_id = '${id}';`)
      for (const [index, bidder] of participants.entries()) {
        const state = bids[index].empire
        state.management.procurement.pending.offer.closesAt = cutoff
        fixture(id, bidder, state)
      }
      const results = await Promise.all(participants.map(account => execute(account, id)))
      assert.equal(results.filter(row => row.empire.management.procurement.active).length, 1)
      assert.equal(participants[results.findIndex(row => row.empire.management.procurement.active)].id, tie)
    })

    await t.test('uses historical recurring deadlines and prevents duplicate offline shipments and penalties', async () => {
      const id = (await createWorld(host, 'Offline standing agreement', 1)).world_id
      const offer = (await execute(host, id)).procurement.offers.find(row => row.kind === 'recurring')
      const producer = offer.resource === 'logs' ? 'logging' : 'farm'
      const offerId = offer.id
      await execute(host, id, { kind: 'construct', plot: 'north-yard', business: producer })
      const accepted = await execute(host, id, { kind: 'contract-accept', offerId })
      const state = accepted.empire
      const fiveDays = 5 * 86_400_000
      state.settledAt -= fiveDays
      state.buildings['north-yard'].paused = true
      state.management.procurement.active.opensAt -= fiveDays
      state.management.procurement.active.dueAt -= fiveDays
      state.management.procurement.active.reserved = { 'north-yard': offer.units }
      fixture(id, host, state)
      const returns = await Promise.all([execute(host, id), execute(host, id)])
      for (const result of returns) {
        assert.equal(result.empire.finance.revenue, offer.units * offer.unitCents)
        assert.equal(result.empire.management.procurement.defaults, 1)
        assert.equal(result.empire.management.procurement.active, undefined)
      }
      const ledger = sql(`select string_agg(kind, ',' order by occurred_at, kind)
        from competitive_private.financial_events where ${dig(id, host)} and
        description in ('Paid contract tranche · Standing supply agreement','Procurement performance bond forfeited');`)
      assert.equal(ledger, 'trade,capital')
    })

    await t.test('settles a fully expanded estate through the real database within the performance budget', async context => {
      const world = (await createWorld(host, 'Settlement benchmark', 1)).world_id
      const initial = await execute(host, world)
      const state = initial.empire
      const plotKeys = [...starterPlots, 'pine-ridge', 'west-landing', 'river-terminal', 'highland', 'rail-junction', 'outer-basin']
      const industries = ['logging', 'sawmill', 'ironMine', 'coalMine', 'steelMill', 'farm', 'foodPlant', 'powerPlant']
      state.cashCents = 1_000_000_000
      state.settledAt -= 7 * 86_400_000
      state.management.nextAutomationAt = state.settledAt + 300_000
      state.management.extraPlots = 6
      state.management.landInvestments = [650_000, 2_400_000, 6_000_000, 13_000_000, 27_000_000, 51_000_000]
      state.management.hubLevel = 5
      plotKeys.forEach((plot, index) => {
        state.buildings[plot] = { business: industries[index % industries.length], level: 10, paused: false, nextCycleAt: state.settledAt + 90_000 }
      })
      for (const resource of ['logs', 'lumber', 'ironOre', 'coal', 'steel', 'grain', 'food', 'energy']) {
        state.management.rules[resource] = {
          buyBelow: 100, sellAbove: 160, dailyLimit: 1_000_000, day: 0, spent: 0, buyEnabled: true, sellEnabled: true,
        }
      }
      fixture(world, host, state)
      const start = performance.now()
      const result = await execute(host, world)
      const milliseconds = performance.now() - start
      assert.equal(result.offline.capped, true)
      assert.equal(result.offline.produced + result.offline.skipped, 11 * 960)
      assert.ok(milliseconds < 5000)
      const events = Number(sql(`select count(*) from competitive_private.financial_events where ${dig(world, host)};`))
      assert.ok(events > 120)
      context.diagnostic(`11 plots, ${events} events persisted, ${milliseconds.toFixed(1)} ms end to end`)
    })
    await t.test('enforces approved confirmed accounts in authenticated RPCs and old and new API entry points', async () => {
      const world = await createWorld(host, 'Alpha membership gate', 2)
      assert.equal((await join(member, world.invite_code)).data, world.world_id)
      const id = world.world_id
      const access = (account, endpoint, body) => globalThis.fetch(`${economyAddress}/v1/${endpoint}`, {
        method: 'POST', headers: { Authorization: `Bearer ${account.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      sql(`insert into competitive_private.alpha_testers(email) values ('${host.email}');
        update competitive_private.alpha_settings set required = true;`)
      try {
        assert.equal((await access(host, 'access', {})).status, 200)
        assert.equal((await access(member, 'access', {})).status, 403)
        assert.equal((await command(member, id)).status, 403)
        assert.equal((await access(member, 'rankings', { worldId: id })).status, 403)
        assert.equal((await access(member, 'briefing', { worldId: id })).status, 403)
        assert.equal((await access(member, 'feedback', { category: 'bug', message: 'Disallowed feedback text', requestId: randomUUID() })).status, 403)
        const locked = await member.api.from('competitive_empires').select('world_id').eq('world_id', id)
        assert.deepEqual(locked.data, [])
        assert.equal(locked.error, null)
        assert.equal((await member.api.rpc('save_player_profile', { p_display_name: 'Revoked member' })).error.code, '42501')
        assert.equal((await join(member, world.invite_code)).error.code, '42501')
        assert.ok(await execute(host, id))
        assert.equal(sql(`select (
          has_table_privilege('authenticated', 'competitive_private.alpha_testers', 'select') or
          has_table_privilege('authenticated', 'competitive_private.alpha_feedback', 'select') or
          has_table_privilege('competitive_engine', 'competitive_private.alpha_feedback', 'select') or
          has_function_privilege('competitive_engine', 'competitive_private.lock_economy_unchecked_alpha(uuid,uuid,uuid)', 'execute') or
          has_function_privilege('authenticated', 'public.alpha_before_user_created(jsonb)', 'execute')
        )::int;`), '0')
        assert.equal(sql(`select public.alpha_before_user_created(jsonb_build_object('user',jsonb_build_object('email','${host.email}')))::text;`), '{}')
        assert.equal(sql(`select public.alpha_before_user_created(jsonb_build_object('user',jsonb_build_object('email','${member.email}')))->'error'->>'http_code';`), '403')
        assert.equal(sql(`do $$
          begin
            perform competitive_private.lock_economy('${member.id}','${id}',null);
            raise exception 'Previous API entry point accepted a revoked member';
          exception when insufficient_privilege then null;
          end $$; select 1;`), '1')
        if (env.SUPABASE_TEST_ALPHA_HOOK === 'true') {
          const approvedEmail = `${tag}-pending@example.com`
          const deniedEmail = `${tag}-denied@example.com`
          sql(`insert into competitive_private.alpha_testers(email) values ('${approvedEmail}');`)
          const auth = client().auth
          const password = `U!9-${randomUUID()}`
          const denied = await auth.signUp({ email: deniedEmail, password })
          assert.match(denied.error?.message ?? '', /approved alpha testers/)
          const approved = await auth.signUp({ email: approvedEmail, password })
          assert.equal(approved.error, null)
          assert.equal(approved.data.session, null)
          await activate(approvedEmail)
          const confirmed = await auth.signInWithPassword({ email: approvedEmail, password })
          assert.equal(confirmed.error, null)
          assert.ok(confirmed.data.session)
          assert.equal((await access({ token: confirmed.data.session.access_token }, 'access', {})).status, 200)
        }
        sql(`update competitive_private.alpha_settings set paused = true;`)
        assert.equal((await access(host, 'access', {})).status, 503)
        assert.deepEqual((await host.api.from('worlds').select('id').eq('id', id)).data, [])
        sql(`update competitive_private.alpha_settings set paused = false;
          delete from competitive_private.alpha_testers where email = '${host.email}';`)
        assert.equal((await access(host, 'access', {})).status, 403)
        assert.equal((await host.api.rpc('revoke_world_invite', { p_world_id: id })).error.code, '42501')
      } finally {
        sql(`update competitive_private.alpha_settings set required = false, paused = false;
          delete from competitive_private.alpha_testers where email like '${tag}%';`)
      }
      assert.equal(sql(`select competitive_private.admit_alpha_request('${host.id}','read',true);`), 'configuration')
    })

    await t.test('stores private feedback once and limits requests across concurrent clients', async () => {
      const submit = (report, token = host.token, type = 'application/json') =>
        globalThis.fetch(`${economyAddress}/v1/feedback`, { method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': type },
          body: JSON.stringify(report),
        })
      const report = { category: 'bug', message: 'Mobile contract detail did not refresh.', requestId: randomUUID() }
      assert.equal((await submit(report, 'invalid.token')).status, 401)
      assert.equal((await submit(report, host.token, 'text/plain')).status, 415)
      assert.equal((await submit({ ...report, cashCents: 99 })).status, 400)
      assert.equal((await submit({ ...report, message: 'a'.repeat(4200) })).status, 413)
      const replies = await Promise.all([submit(report), submit(report)])
      for (const reply of replies) {
        assert.equal(reply.status, 200)
        assert.match(reply.headers.get('x-request-id'), /^[0-9a-f-]{36}$/)
        assert.equal((await reply.json()).id, report.requestId)
      }
      assert.equal((await submit({ ...report, message: 'This conflicts with the stored request.' })).status, 409)
      assert.equal(sql(`select count(*) from competitive_private.alpha_feedback where report_id = '${report.requestId}';`), '1')
      const more = await Promise.all(Array.from({ length: 5 }, () => submit({ ...report, requestId: randomUUID() })))
      assert.equal(more.filter(reply => reply.status === 200).length, 2)
      assert.equal(more.filter(reply => reply.status === 429).length, 3)
      assert.equal(more.find(reply => reply.status === 429).headers.get('retry-after'), '3600')
    })

  }

  await t.test('logs out the current client session', async () => {
    assert.ok((await member.api.auth.getSession()).data.session)
    const logout = await member.api.auth.signOut({ scope: 'local' })
    assert.equal(logout.error?.code, undefined)
    assert.equal((await member.api.auth.getSession()).data.session, null)
    assert.ok((await member.api.from('worlds').select('*')).error)
  })
})
