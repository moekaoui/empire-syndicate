create function competitive_private.require_profile()
returns uuid
language plpgsql stable
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not exists (select 1 from public.player_profiles p where p.id = actor) then
    raise exception 'Save a player profile first.' using errcode = '42501';
  end if;
  return actor;
end;
$$;

create function competitive_private.initialize_member(target_world uuid, actor uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  initialized_at timestamptz := clock_timestamp();
  rules text;
  starting_cash bigint;
begin
  select r.id, r.starting_cash_cents into strict rules, starting_cash
  from public.worlds w
  join competitive_private.rulesets r on r.id = w.ruleset_id
  where w.id = target_world;

  insert into public.world_members (world_id, player_id, joined_at)
  values (target_world, actor, initialized_at);

  insert into public.competitive_empires (world_id, player_id, cash_cents, settled_at, created_at)
  values (target_world, actor, starting_cash, initialized_at, initialized_at);

  insert into public.competitive_plots (world_id, player_id, plot_key)
  select target_world, actor, p.plot_key
  from competitive_private.starter_plots p where p.ruleset_id = rules;
end;
$$;

create function competitive_private.issue_invite(target_world uuid)
returns table (invite_code text, expires_at timestamptz)
language plpgsql
set search_path = ''
as $$
declare
  code text := encode(extensions.gen_random_bytes(16), 'hex');
  deadline timestamptz := clock_timestamp() + interval '7 days';
begin
  insert into competitive_private.world_invites (world_id, code_digest, expires_at)
  values (target_world, extensions.digest(code, 'sha256'), deadline)
  on conflict (world_id) do update
  set code_digest = excluded.code_digest, expires_at = excluded.expires_at;

  return query select code, deadline;
end;
$$;

create function public.save_player_profile(p_display_name text)
returns public.player_profiles
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  clean_name text := btrim(p_display_name);
  saved public.player_profiles;
begin
  if actor is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if clean_name is null or char_length(clean_name) not between 1 and 40 then
    raise exception 'Enter a display name between 1 and 40 characters.' using errcode = '22023';
  end if;

  insert into public.player_profiles (id, display_name) values (actor, clean_name)
  on conflict (id) do update set display_name = excluded.display_name
  returning * into saved;
  return saved;
end;
$$;

create function public.create_world(p_name text, p_capacity integer)
returns table (world_id uuid, invite_code text, expires_at timestamptz)
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := competitive_private.require_profile();
  clean_name text := btrim(p_name);
  new_id uuid;
begin
  if clean_name is null or char_length(clean_name) not between 1 and 60 then
    raise exception 'Enter a world name between 1 and 60 characters.' using errcode = '22023';
  end if;
  if p_capacity is null or p_capacity not between 1 and 20 then
    raise exception 'Choose a capacity from 1 to 20, including the host.' using errcode = '22023';
  end if;

  insert into public.worlds (name, owner_id, capacity)
  values (clean_name, actor, p_capacity) returning id into new_id;
  perform competitive_private.initialize_member(new_id, actor);

  return query select new_id, i.invite_code, i.expires_at
  from competitive_private.issue_invite(new_id) i;
end;
$$;

create function public.regenerate_world_invite(p_world_id uuid)
returns table (invite_code text, expires_at timestamptz)
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := competitive_private.require_profile();
begin
  -- Serialize rotation with joins, which lock the same world row before checking the code again.
  perform 1 from public.worlds w
  where w.id = p_world_id and w.owner_id = actor and competitive_private.is_world_member(w.id)
  for update;
  if not found then
    raise exception 'Only the world owner may regenerate invitations.' using errcode = '42501';
  end if;

  return query select i.invite_code, i.expires_at from competitive_private.issue_invite(p_world_id) i;
end;
$$;

create function public.join_world(p_invite_code text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := competitive_private.require_profile();
  code text := lower(btrim(p_invite_code));
  wanted_digest bytea;
  target_world uuid;
  maximum integer;
begin
  if code is null or code !~ '^[a-f0-9]{32}$' then
    raise exception 'This invitation is invalid or expired.' using errcode = '22023';
  end if;
  wanted_digest := extensions.digest(code, 'sha256');

  select i.world_id into target_world from competitive_private.world_invites i
  where i.code_digest = wanted_digest;
  select w.capacity into maximum from public.worlds w where w.id = target_world for update;

  -- Read again after acquiring the world lock so in-flight rotation revokes the old code.
  if maximum is null or not exists (
    select 1 from competitive_private.world_invites i
    where i.world_id = target_world and i.code_digest = wanted_digest and i.expires_at > clock_timestamp()
  ) then
    raise exception 'This invitation is invalid or expired.' using errcode = '22023';
  end if;

  if competitive_private.is_world_member(target_world) then
    return target_world;
  end if;

  if (select count(*) from public.world_members m where m.world_id = target_world) >= maximum then
    raise exception 'This world is full.' using errcode = 'P0001';
  end if;

  -- Version the locked row on admission. A join with a stale REPEATABLE READ
  -- snapshot then gets a serialization failure instead of counting an old roster.
  update public.worlds w set capacity = w.capacity where w.id = target_world;
  perform competitive_private.initialize_member(target_world, actor);
  return target_world;
end;
$$;

revoke all on function competitive_private.require_profile(), competitive_private.initialize_member(uuid, uuid),
  competitive_private.issue_invite(uuid) from public, anon, authenticated;
revoke all on function public.save_player_profile(text), public.create_world(text, integer),
  public.regenerate_world_invite(uuid), public.join_world(text) from public, anon, authenticated;
grant execute on function public.save_player_profile(text), public.create_world(text, integer),
  public.regenerate_world_invite(uuid), public.join_world(text) to authenticated;
