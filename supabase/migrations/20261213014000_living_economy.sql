create table competitive_private.world_markets (
  world_id uuid primary key references public.worlds (id) on delete cascade,
  event_secret uuid not null default gen_random_uuid(),
  starts_at timestamptz default (clock_timestamp() + interval '12 hours')
);

alter table competitive_private.world_markets enable row level security;
revoke all on competitive_private.world_markets from public, anon, authenticated, competitive_engine;

insert into competitive_private.world_markets (world_id) select id from public.worlds;

create function competitive_private.initialize_world_market()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into competitive_private.world_markets (world_id) values (new.id);
  return new;
end;
$$;

create trigger initialize_world_market
after insert on public.worlds
for each row execute function competitive_private.initialize_world_market();

create function competitive_private.read_world_market(actor uuid, target_world uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare market competitive_private.world_markets;
begin
  select w.* into market from competitive_private.world_markets w
  join public.world_members m on m.world_id = w.world_id
  where w.world_id = target_world and m.player_id = actor;
  if not found then
    raise exception 'World membership is required.' using errcode = '42501';
  end if;
  return jsonb_build_object('secret', market.event_secret,
    'startsAt', ceil(extract(epoch from market.starts_at) * 1000)::bigint);
end;
$$;

create table competitive_private.estate_visits (
  world_id uuid not null,
  player_id uuid not null,
  last_visit_at timestamptz not null,
  revision bigint not null,
  briefing jsonb not null,
  primary key (world_id, player_id),
  foreign key (world_id, player_id) references public.competitive_empires (world_id, player_id) on delete cascade
);

alter table competitive_private.estate_visits enable row level security;
revoke all on competitive_private.estate_visits from public, anon, authenticated, competitive_engine;

create function competitive_private.visit_briefing(actor uuid, target_world uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  estate public.competitive_empires;
  previous competitive_private.estate_visits;
  at_time timestamptz;
  report jsonb;
  earnings bigint;
  expenses bigint;
  positions integer[];
  checkpoints timestamptz[];
begin
  select e.* into estate from public.competitive_empires e
  join public.world_members m on (m.world_id, m.player_id) = (e.world_id, e.player_id)
  where e.world_id = target_world and e.player_id = actor for update of e;
  if not found then
    raise exception 'World membership is required.' using errcode = '42501';
  end if;
  at_time := clock_timestamp();

  select v.* into previous from competitive_private.estate_visits v
  where v.world_id = target_world and v.player_id = actor;
  if previous.last_visit_at > at_time - interval '30 minutes' then
    return previous.briefing;
  end if;

  select coalesce(sum(f.amount_cents) filter (where f.amount_cents > 0 and f.kind in ('trade', 'capital', 'opening-order')), 0),
    -coalesce(sum(f.amount_cents) filter (where f.amount_cents < 0 and f.kind in ('trade', 'freight', 'operations', 'repair', 'capital', 'interest')), 0)
    into earnings, expenses
  from competitive_private.financial_events f
  where f.world_id = target_world and f.player_id = actor
    and f.revision > coalesce(previous.revision, 0) and f.revision <= estate.state_version;

  -- Ranking comparisons use two observed days with actual standings and a recent latest sample.
  with sampled_days as (
    select h.sample_day from competitive_private.rank_history h
    where h.world_id = target_world and h.player_id = actor
    order by h.sample_day desc limit 2
  ), standings as (
    select h.sample_day, h.player_id, h.calculated_at,
      rank() over (partition by h.sample_day order by h.net_worth desc)::integer as position
    from competitive_private.rank_history h join sampled_days d on d.sample_day = h.sample_day
    where h.world_id = target_world
  )
  select array_agg(s.position order by s.sample_day desc), array_agg(s.calculated_at order by s.sample_day desc)
    into positions, checkpoints
  from standings s where s.player_id = actor;

  report := jsonb_build_object(
    'since', floor(extract(epoch from coalesce(previous.last_visit_at, estate.created_at)) * 1000)::bigint,
    'at', floor(extract(epoch from at_time) * 1000)::bigint, 'earnings', earnings, 'expenses', expenses,
    'rank', case when cardinality(positions) = 2 and checkpoints[1] >= at_time - interval '36 hours'
      then jsonb_build_object('latest', positions[1], 'previous', positions[2],
        'latestAt', floor(extract(epoch from checkpoints[1]) * 1000)::bigint,
        'previousAt', floor(extract(epoch from checkpoints[2]) * 1000)::bigint) end
  );
  insert into competitive_private.estate_visits (world_id, player_id, last_visit_at, revision, briefing)
  values (target_world, actor, at_time, estate.state_version, report)
  on conflict (world_id, player_id) do update
  set last_visit_at = excluded.last_visit_at, revision = excluded.revision, briefing = excluded.briefing;
  return report;
end;
$$;

revoke all on function competitive_private.initialize_world_market(),
  competitive_private.read_world_market(uuid, uuid), competitive_private.visit_briefing(uuid, uuid)
  from public, anon, authenticated, competitive_engine;
grant execute on function competitive_private.read_world_market(uuid, uuid),
  competitive_private.visit_briefing(uuid, uuid) to competitive_engine;
