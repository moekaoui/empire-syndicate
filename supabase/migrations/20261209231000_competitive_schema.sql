create schema competitive_private;
revoke all on schema competitive_private from public, anon, authenticated;

create extension if not exists pgcrypto with schema extensions;

create table competitive_private.rulesets (
  id text primary key,
  starting_cash_cents bigint not null check (starting_cash_cents >= 0)
);

insert into competitive_private.rulesets (id, starting_cash_cents)
values ('3.5', 2500000);

create table competitive_private.starter_plots (
  ruleset_id text not null references competitive_private.rulesets (id),
  plot_key text not null,
  primary key (ruleset_id, plot_key)
);

insert into competitive_private.starter_plots (ruleset_id, plot_key) values
  ('3.5', 'north-yard'),
  ('3.5', 'iron-crossing'),
  ('3.5', 'central-works'),
  ('3.5', 'east-terminal'),
  ('3.5', 'south-basin');

create table public.player_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40 and display_name = btrim(display_name)),
  created_at timestamptz not null default now()
);

create table public.worlds (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  owner_id uuid not null references public.player_profiles (id),
  capacity smallint not null check (capacity between 1 and 20),
  ruleset_id text not null default '3.5' references competitive_private.rulesets (id),
  created_at timestamptz not null default now()
);

create table public.world_members (
  world_id uuid not null references public.worlds (id) on delete cascade,
  player_id uuid not null references public.player_profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (world_id, player_id)
);
create index world_members_player_idx on public.world_members (player_id, world_id);

-- A world and its host membership are created atomically in the same transaction.
alter table public.worlds add constraint world_owner_is_member
  foreign key (id, owner_id) references public.world_members (world_id, player_id)
  deferrable initially deferred;

create table public.competitive_empires (
  world_id uuid not null,
  player_id uuid not null,
  cash_cents bigint not null check (cash_cents >= 0),
  state_version bigint not null default 0 check (state_version >= 0),
  settled_at timestamptz not null,
  created_at timestamptz not null,
  primary key (world_id, player_id),
  foreign key (world_id, player_id) references public.world_members (world_id, player_id) on delete cascade
);

create table public.competitive_plots (
  world_id uuid not null,
  player_id uuid not null,
  plot_key text not null,
  primary key (world_id, player_id, plot_key),
  foreign key (world_id, player_id) references public.competitive_empires (world_id, player_id) on delete cascade
);

create table competitive_private.world_invites (
  world_id uuid primary key references public.worlds (id) on delete cascade,
  code_digest bytea not null unique check (octet_length(code_digest) = 32),
  expires_at timestamptz not null
);

-- Reserved for 4B. The authoritative transaction will derive qualifying shipments,
-- write the claim and credit cash atomically. No browser role can submit a claim.
create table competitive_private.opening_order_claims (
  world_id uuid not null,
  player_id uuid not null,
  slot smallint not null check (slot between 1 and 3),
  product text not null check (product in ('logs', 'lumber', 'ironOre', 'coal', 'steel', 'grain', 'food', 'energy')),
  eligible_units integer not null check (eligible_units >= 24),
  award_cents bigint not null check (award_cents = 150000),
  claimed_at timestamptz not null default now(),
  primary key (world_id, player_id, slot),
  unique (world_id, player_id, product),
  foreign key (world_id, player_id) references public.competitive_empires (world_id, player_id) on delete cascade
);

-- Reserved for 4B. A command's normalized payload digest binds an idempotency
-- key to one request. Store the resulting revision/response in the same transaction.
create table competitive_private.action_receipts (
  world_id uuid not null,
  player_id uuid not null,
  request_id uuid not null,
  request_digest bytea not null check (octet_length(request_digest) = 32),
  applied_version bigint not null check (applied_version > 0),
  response jsonb not null,
  applied_at timestamptz not null default now(),
  primary key (world_id, player_id, request_id),
  foreign key (world_id, player_id) references public.competitive_empires (world_id, player_id) on delete cascade
);

revoke all on all tables in schema competitive_private from public, anon, authenticated;
revoke all on public.player_profiles, public.worlds, public.world_members,
  public.competitive_empires, public.competitive_plots from public, anon, authenticated;
grant select on public.player_profiles, public.worlds, public.world_members,
  public.competitive_empires, public.competitive_plots to authenticated;

alter table public.player_profiles enable row level security;
alter table public.worlds enable row level security;
alter table public.world_members enable row level security;
alter table public.competitive_empires enable row level security;
alter table public.competitive_plots enable row level security;
alter table competitive_private.rulesets enable row level security;
alter table competitive_private.starter_plots enable row level security;
alter table competitive_private.world_invites enable row level security;
alter table competitive_private.opening_order_claims enable row level security;
alter table competitive_private.action_receipts enable row level security;

create function competitive_private.is_world_member(target_world uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.world_members m
    where m.world_id = target_world and m.player_id = (select auth.uid())
  );
$$;

-- Expose the helper only to policy evaluation. This schema is outside the REST API.
grant usage on schema competitive_private to authenticated;
revoke all on function competitive_private.is_world_member(uuid) from public, anon, authenticated;
grant execute on function competitive_private.is_world_member(uuid) to authenticated;

create policy player_reads_own_profile on public.player_profiles
  for select to authenticated using (id = (select auth.uid()));
create policy members_read_world on public.worlds
  for select to authenticated using (competitive_private.is_world_member(id));
create policy members_read_roster on public.world_members
  for select to authenticated using (competitive_private.is_world_member(world_id));
create policy members_read_own_empire on public.competitive_empires
  for select to authenticated using (player_id = (select auth.uid()) and competitive_private.is_world_member(world_id));
create policy members_read_own_plots on public.competitive_plots
  for select to authenticated using (player_id = (select auth.uid()) and competitive_private.is_world_member(world_id));
