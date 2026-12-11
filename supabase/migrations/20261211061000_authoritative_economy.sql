-- The server logs in as a separately provisioned login inheriting this role.
-- Its privileges are limited to the two functions below.
do $role$
begin
  create role competitive_engine nologin;
exception when duplicate_object then
  -- PostgreSQL roles survive local database resets.
  null;
end;
$role$;
grant usage on schema competitive_private to competitive_engine;

alter table public.worlds add column market_seed integer not null
  default (('x' || left(replace(gen_random_uuid()::text, '-', ''), 8))::bit(32)::integer);
alter table public.competitive_empires add column net_worth_cents bigint not null default 2500000;

create table competitive_private.economy_states (
  world_id uuid not null,
  player_id uuid not null,
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  primary key (world_id, player_id),
  foreign key (world_id, player_id) references public.competitive_empires (world_id, player_id) on delete cascade
);

create table competitive_private.financial_events (
  world_id uuid not null,
  player_id uuid not null,
  revision bigint not null,
  ordinal integer not null,
  occurred_at timestamptz not null,
  kind text not null,
  amount_cents bigint not null,
  description text not null,
  primary key (world_id, player_id, revision, ordinal),
  foreign key (world_id, player_id) references public.competitive_empires (world_id, player_id) on delete cascade
);

alter table competitive_private.economy_states enable row level security;
alter table competitive_private.financial_events enable row level security;
revoke all on competitive_private.economy_states, competitive_private.financial_events
  from public, anon, authenticated, competitive_engine;

create function competitive_private.lock_economy(actor uuid, target_world uuid, request uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  estate public.competitive_empires;
  snapshot jsonb;
  prior competitive_private.action_receipts;
  world_seed integer;
  rules text;
begin
  -- Both owner and membership must match the authenticated actor forwarded by the server.
  select e.* into estate from public.competitive_empires e
  join public.world_members m on (m.world_id, m.player_id) = (e.world_id, e.player_id)
  where e.world_id = target_world and e.player_id = actor for update of e;
  if not found then
    raise exception 'World membership is required.' using errcode = '42501';
  end if;
  select w.market_seed, w.ruleset_id into strict world_seed, rules from public.worlds w where w.id = target_world;
  select s.snapshot into snapshot from competitive_private.economy_states s
    where s.world_id = target_world and s.player_id = actor;
  if request is not null then
    select r.* into prior from competitive_private.action_receipts r
      where r.world_id = target_world and r.player_id = actor and r.request_id = request;
  end if;
  return jsonb_build_object(
    'snapshot', snapshot, 'cash', estate.cash_cents, 'netWorth', estate.net_worth_cents,
    'revision', estate.state_version::text,
    'settledAt', floor(extract(epoch from estate.settled_at) * 1000)::bigint,
    'now', floor(extract(epoch from clock_timestamp()) * 1000)::bigint,
    'seed', world_seed, 'ruleset', rules,
    'priorDigest', encode(prior.request_digest, 'hex'), 'priorResponse', prior.response
  );
end;
$$;

create function competitive_private.commit_economy(
  actor uuid, target_world uuid, expected_revision bigint, snapshot jsonb, net_worth bigint,
  plot_keys text[], journal jsonb, request uuid, digest bytea, response jsonb
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  next_revision bigint := expected_revision + 1;
  claimed integer;
  new_claims integer;
begin
  update public.competitive_empires e
    set cash_cents = (snapshot->>'cashCents')::bigint,
        settled_at = to_timestamp((snapshot->>'settledAt')::bigint / 1000.0),
        net_worth_cents = net_worth, state_version = next_revision
  where e.world_id = target_world and e.player_id = actor and e.state_version = expected_revision
    and exists (select 1 from public.world_members m where m.world_id = target_world and m.player_id = actor)
    and to_timestamp((snapshot->>'settledAt')::bigint / 1000.0) >= e.settled_at - interval '1 millisecond'
    and to_timestamp((snapshot->>'settledAt')::bigint / 1000.0) <= clock_timestamp();
  if not found then
    raise exception 'Estate changed while applying a command.' using errcode = '40001';
  end if;

  insert into competitive_private.economy_states (world_id, player_id, snapshot)
  values (target_world, actor, snapshot)
  on conflict (world_id, player_id) do update set snapshot = excluded.snapshot;

  delete from public.competitive_plots p
    where p.world_id = target_world and p.player_id = actor and not (p.plot_key = any(plot_keys));
  insert into public.competitive_plots (world_id, player_id, plot_key)
  select target_world, actor, unnest(plot_keys) on conflict do nothing;

  -- Persist distinct completed orders while the estate remains locked. Missing old
  -- claims (including after recovery) invalidate the entire crediting transaction.
  if exists (
    select 1 from competitive_private.opening_order_claims c
    where c.world_id = target_world and c.player_id = actor
      and coalesce((snapshot #>> array['management', 'openingOrders', c.product])::integer, 0) <> 24
  ) then
    raise exception 'Opening-order state cannot discard prior claims.' using errcode = '23514';
  end if;
  select count(*) into claimed from competitive_private.opening_order_claims c
    where c.world_id = target_world and c.player_id = actor;
  insert into competitive_private.opening_order_claims (world_id, player_id, slot, product, eligible_units, award_cents)
  select target_world, actor, (claimed + row_number() over (order by j.key))::smallint, j.key, 24, 150000
    from jsonb_each_text(snapshot #> '{management,openingOrders}') j
    where j.value = '24' and not exists (
      select 1 from competitive_private.opening_order_claims c
      where c.world_id = target_world and c.player_id = actor and c.product = j.key
    );

  get diagnostics new_claims = row_count;
  if new_claims <> (
    select count(*) from jsonb_array_elements(journal) j where j->>'kind' = 'opening-order'
  ) or exists (
    select 1 from jsonb_array_elements(journal) j
    where j->>'kind' = 'opening-order' and (j->>'amount')::bigint is distinct from 150000
  ) then
    raise exception 'Opening-order credits must match newly claimed awards.' using errcode = '23514';
  end if;

  insert into competitive_private.financial_events
    (world_id, player_id, revision, ordinal, occurred_at, kind, amount_cents, description)
  select target_world, actor, next_revision, j.ordinality::integer,
    to_timestamp((j.data->>'at')::bigint / 1000.0), j.data->>'kind', (j.data->>'amount')::bigint, j.data->>'description'
  from jsonb_array_elements(journal) with ordinality j(data, ordinality);

  if request is not null then
    insert into competitive_private.action_receipts
      (world_id, player_id, request_id, request_digest, applied_version, response)
    values (target_world, actor, request, digest, next_revision, response);
  end if;
end;
$$;

revoke all on function competitive_private.lock_economy(uuid, uuid, uuid),
  competitive_private.commit_economy(uuid, uuid, bigint, jsonb, bigint, text[], jsonb, uuid, bytea, jsonb)
  from public, anon, authenticated;
grant execute on function competitive_private.lock_economy(uuid, uuid, uuid),
  competitive_private.commit_economy(uuid, uuid, bigint, jsonb, bigint, text[], jsonb, uuid, bytea, jsonb)
  to competitive_engine;

notify pgrst, 'reload schema';
