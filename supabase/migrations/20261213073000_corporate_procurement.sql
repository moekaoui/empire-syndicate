alter table competitive_private.world_markets
  add column procurement_at timestamptz not null default date_trunc('minute', clock_timestamp());

create or replace function competitive_private.read_world_market(actor uuid, target_world uuid)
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
    'startsAt', ceil(extract(epoch from market.starts_at) * 1000)::bigint,
    'procurementAt', floor(extract(epoch from market.procurement_at) * 1000)::bigint);
end;
$$;

create table competitive_private.tender_rounds (
  world_id uuid not null references public.worlds (id) on delete cascade,
  round_number bigint not null check (round_number >= 0),
  closes_at timestamptz not null,
  resolved_at timestamptz,
  winner uuid,
  primary key (world_id, round_number)
);

create table competitive_private.sealed_bids (
  world_id uuid not null,
  round_number bigint not null,
  player_id uuid not null,
  unit_cents bigint not null check (unit_cents > 0),
  reputation integer not null check (reputation between 0 and 100),
  tie_key text not null,
  primary key (world_id, round_number, player_id),
  foreign key (world_id, round_number) references competitive_private.tender_rounds (world_id, round_number) on delete cascade,
  foreign key (world_id, player_id) references public.world_members (world_id, player_id) on delete cascade
);

alter table competitive_private.tender_rounds enable row level security;
alter table competitive_private.sealed_bids enable row level security;
revoke all on competitive_private.tender_rounds, competitive_private.sealed_bids
  from public, anon, authenticated, competitive_engine;

create function competitive_private.submit_sealed_bid(
  actor uuid, target_world uuid, target_round bigint, price bigint, standing integer
) returns void language plpgsql security definer set search_path = ''
as $$
declare
  market competitive_private.world_markets;
  tender competitive_private.tender_rounds;
  first_ms bigint;
  close_time timestamptz;
begin
  select w.* into market from competitive_private.world_markets w
  join public.world_members m on m.world_id = w.world_id
  where w.world_id = target_world and m.player_id = actor;
  if not found then
    raise exception 'World membership is required.' using errcode = '42501';
  end if;
  first_ms := floor(extract(epoch from market.procurement_at) * 1000)::bigint;
  if target_round <> floor((extract(epoch from clock_timestamp()) * 1000 - first_ms) / 345600000)::bigint then
    raise exception 'The tender round has closed.' using errcode = 'P0001';
  end if;
  close_time := to_timestamp((first_ms + target_round * 345600000 + 129600000) / 1000.0);
  insert into competitive_private.tender_rounds (world_id, round_number, closes_at)
    values (target_world, target_round, close_time) on conflict do nothing;
  select t.* into strict tender from competitive_private.tender_rounds t
  where t.world_id = target_world and t.round_number = target_round for update;
  if tender.resolved_at is not null or clock_timestamp() >= tender.closes_at then
    raise exception 'The tender round has closed.' using errcode = 'P0001';
  end if;
  insert into competitive_private.sealed_bids (world_id, round_number, player_id, unit_cents, reputation, tie_key)
  values (target_world, target_round, actor, price, standing,
    md5(market.event_secret::text || ':' || target_round::text || ':' || actor::text));
end;
$$;

create function competitive_private.resolve_sealed_tender(actor uuid, target_world uuid, target_round bigint)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  tender competitive_private.tender_rounds;
  successful_bid uuid;
begin
  if not exists (select 1 from public.world_members m where m.world_id = target_world and m.player_id = actor) then
    raise exception 'World membership is required.' using errcode = '42501';
  end if;
  select t.* into tender from competitive_private.tender_rounds t
  where t.world_id = target_world and t.round_number = target_round;
  if not found or clock_timestamp() < tender.closes_at then return null; end if;
  if tender.resolved_at is not null then return tender.winner; end if;

  select t.* into strict tender from competitive_private.tender_rounds t
  where t.world_id = target_world and t.round_number = target_round for update;
  if tender.resolved_at is not null then return tender.winner; end if;
  select b.player_id into successful_bid from competitive_private.sealed_bids b
  where b.world_id = target_world and b.round_number = target_round
  order by b.unit_cents, b.reputation desc, b.tie_key, b.player_id limit 1;

  update competitive_private.tender_rounds set winner = successful_bid, resolved_at = clock_timestamp()
  where world_id = target_world and round_number = target_round;
  return successful_bid;
end;
$$;

revoke all on function competitive_private.submit_sealed_bid(uuid,uuid,bigint,bigint,integer),
  competitive_private.resolve_sealed_tender(uuid,uuid,bigint) from public, anon, authenticated, competitive_engine;
grant execute on function competitive_private.submit_sealed_bid(uuid,uuid,bigint,bigint,integer),
  competitive_private.resolve_sealed_tender(uuid,uuid,bigint) to competitive_engine;
