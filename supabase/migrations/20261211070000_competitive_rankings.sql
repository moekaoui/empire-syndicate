create table competitive_private.world_rankings (
  world_id uuid primary key references public.worlds (id) on delete cascade,
  calculated_at timestamptz,
  players jsonb not null default '[]'::jsonb check (jsonb_typeof(players) = 'array')
);

create table competitive_private.rank_history (
  world_id uuid not null,
  player_id uuid not null,
  sample_day date not null,
  calculated_at timestamptz not null,
  net_worth bigint not null,
  operating_profit bigint not null,
  revenue bigint not null,
  primary key (world_id, player_id, sample_day),
  foreign key (world_id, player_id) references public.world_members (world_id, player_id) on delete cascade
);

alter table competitive_private.world_rankings enable row level security;
alter table competitive_private.rank_history enable row level security;
revoke all on competitive_private.world_rankings, competitive_private.rank_history
  from public, anon, authenticated, competitive_engine;

create function competitive_private.rank_samples(actor uuid, target_world uuid)
returns jsonb
language sql stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'at', floor(extract(epoch from h.calculated_at) * 1000)::bigint,
    'netWorth', h.net_worth, 'profit', h.operating_profit, 'revenue', h.revenue
  ) order by h.sample_day), '[]'::jsonb)
  from (
    select * from competitive_private.rank_history r
    where r.world_id = target_world and r.player_id = actor
    order by r.sample_day desc limit 90
  ) h
$$;
revoke all on function competitive_private.rank_samples(uuid, uuid) from public, anon, authenticated;

create function competitive_private.lock_rankings(actor uuid, target_world uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  room public.worlds;
  cached competitive_private.world_rankings;
  view_time timestamptz;
  estates jsonb;
begin
  if not exists (select 1 from public.world_members m where m.world_id = target_world and m.player_id = actor) then
    raise exception 'World membership is required.' using errcode = '42501';
  end if;
  insert into competitive_private.world_rankings (world_id) values (target_world) on conflict do nothing;
  select r.* into strict cached from competitive_private.world_rankings r where r.world_id = target_world for update;
  view_time := clock_timestamp();
  if cached.calculated_at > view_time - interval '60 seconds'
     and jsonb_array_length(cached.players) = (select count(*) from public.world_members m where m.world_id = target_world) then
    select w.* into strict room from public.worlds w where w.id = target_world;
    return jsonb_build_object(
      'calculatedAt', floor(extract(epoch from cached.calculated_at) * 1000)::bigint, 'players', cached.players,
      'worldName', room.name, 'capacity', room.capacity,
      'history', competitive_private.rank_samples(actor, target_world)
    );
  end if;

  -- Lock admission and each estate until the snapshot is recorded. An economic
  -- command locks at most one estate and does not lock the world row.
  select w.* into strict room from public.worlds w where w.id = target_world for share;
  perform 1 from public.competitive_empires e where e.world_id = target_world order by e.player_id for share;
  view_time := clock_timestamp();
  select jsonb_agg(jsonb_build_object(
    'playerId', p.id, 'displayName', p.display_name, 'host', p.id = room.owner_id,
    'cash', e.cash_cents, 'settledAt', floor(extract(epoch from e.settled_at) * 1000)::bigint, 'snapshot', s.snapshot
  ) order by p.id) into estates
  from public.competitive_empires e
  join public.player_profiles p on p.id = e.player_id
  left join competitive_private.economy_states s on (s.world_id, s.player_id) = (e.world_id, e.player_id)
  where e.world_id = target_world;

  return jsonb_build_object(
    'calculatedAt', floor(extract(epoch from view_time) * 1000)::bigint,
    'worldName', room.name, 'capacity', room.capacity, 'seed', room.market_seed, 'ruleset', room.ruleset_id, 'estates', estates
  );
end;
$$;

create function competitive_private.store_rankings(actor uuid, target_world uuid, calculated_ms bigint, board jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  cutoff timestamptz := to_timestamp(calculated_ms / 1000.0);
begin
  if not exists (select 1 from public.world_members m where m.world_id = target_world and m.player_id = actor) then
    raise exception 'World membership is required.' using errcode = '42501';
  end if;
  if cutoff > clock_timestamp() or jsonb_array_length(board) <>
     (select count(*) from public.world_members m where m.world_id = target_world) then
    raise exception 'Invalid ranking snapshot.' using errcode = '23514';
  end if;

  update competitive_private.world_rankings r set calculated_at = cutoff, players = board
  where r.world_id = target_world and (r.calculated_at is null or r.calculated_at <= cutoff);
  if not found then
    raise exception 'A more recent ranking snapshot was published.' using errcode = '40001';
  end if;

  insert into competitive_private.rank_history (world_id, player_id, sample_day, calculated_at, net_worth, operating_profit, revenue)
  select target_world, (p->>'playerId')::uuid, (cutoff at time zone 'UTC')::date, cutoff,
    (p->>'netWorth')::bigint, (p->>'profit')::bigint, (p->>'revenue')::bigint
  from jsonb_array_elements(board) p
  on conflict (world_id, player_id, sample_day) do update
  set calculated_at = excluded.calculated_at, net_worth = excluded.net_worth,
      operating_profit = excluded.operating_profit, revenue = excluded.revenue;

  return competitive_private.rank_samples(actor, target_world);
end;
$$;

revoke all on function competitive_private.lock_rankings(uuid, uuid),
  competitive_private.store_rankings(uuid, uuid, bigint, jsonb) from public, anon, authenticated;
grant execute on function competitive_private.lock_rankings(uuid, uuid),
  competitive_private.store_rankings(uuid, uuid, bigint, jsonb) to competitive_engine;

create function public.update_world_settings(p_world_id uuid, p_name text, p_capacity integer)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := competitive_private.require_profile();
  clean_name text := btrim(p_name);
begin
  perform 1 from public.worlds w where w.id = p_world_id and w.owner_id = actor
    and competitive_private.is_world_member(w.id) for update;
  if not found then
    raise exception 'Only the host can manage world settings.' using errcode = '42501';
  end if;
  if clean_name is null or char_length(clean_name) not between 1 and 60 then
    raise exception 'Enter a world name between 1 and 60 characters.' using errcode = '22023';
  end if;
  if p_capacity is null or p_capacity not between 1 and 20 or p_capacity <
     (select count(*) from public.world_members m where m.world_id = p_world_id) then
    raise exception 'Capacity must cover current members and be at most 20.' using errcode = '22023';
  end if;
  update public.worlds w set name = clean_name, capacity = p_capacity where w.id = p_world_id;
end;
$$;

create function public.revoke_world_invite(p_world_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare actor uuid := competitive_private.require_profile();
begin
  perform 1 from public.worlds w where w.id = p_world_id and w.owner_id = actor
    and competitive_private.is_world_member(w.id) for update;
  if not found then
    raise exception 'Only the host can revoke the invitation.' using errcode = '42501';
  end if;
  delete from competitive_private.world_invites i where i.world_id = p_world_id;
end;
$$;

revoke all on function public.update_world_settings(uuid, text, integer), public.revoke_world_invite(uuid)
  from public, anon, authenticated;
grant execute on function public.update_world_settings(uuid, text, integer), public.revoke_world_invite(uuid) to authenticated;
notify pgrst, 'reload schema';
