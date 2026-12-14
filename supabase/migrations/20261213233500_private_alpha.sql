create table competitive_private.alpha_settings (
  singleton boolean primary key default true check (singleton),
  required boolean not null default false,
  paused boolean not null default false
);
insert into competitive_private.alpha_settings default values;

create table competitive_private.alpha_testers (
  email text primary key check (email = lower(btrim(email)) and char_length(email) between 3 and 254),
  approved_at timestamptz not null default clock_timestamp()
);

create table competitive_private.alpha_rate_windows (
  actor_id uuid not null references auth.users(id) on delete cascade,
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null check (hits > 0),
  primary key (actor_id, bucket)
);

create table competitive_private.alpha_feedback (
  actor_id uuid not null references auth.users(id) on delete cascade,
  report_id uuid not null,
  category text not null check (category in ('bug', 'feedback')),
  message text not null check (char_length(message) between 12 and 2000),
  submitted_at timestamptz not null default clock_timestamp(),
  primary key (actor_id, report_id)
);
create index alpha_feedback_recent on competitive_private.alpha_feedback (submitted_at desc);

alter table competitive_private.alpha_settings enable row level security;
alter table competitive_private.alpha_testers enable row level security;
alter table competitive_private.alpha_rate_windows enable row level security;
alter table competitive_private.alpha_feedback enable row level security;
revoke all on competitive_private.alpha_settings, competitive_private.alpha_testers,
  competitive_private.alpha_rate_windows, competitive_private.alpha_feedback from public, anon, authenticated, competitive_engine;

create function competitive_private.alpha_allowed(actor uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select actor is not null and
    (select not paused from competitive_private.alpha_settings where singleton) is true and (
    (select not required from competitive_private.alpha_settings where singleton) is true or
    exists (
      select 1 from auth.users u
      join competitive_private.alpha_testers t on t.email = lower(u.email)
      where u.id = actor and u.email_confirmed_at is not null and not u.is_anonymous
    )
  );
$$;

create function competitive_private.alpha_session_allowed()
returns boolean language sql stable security definer set search_path = ''
as $$ select competitive_private.alpha_allowed(auth.uid()); $$;

create policy alpha_profiles on public.player_profiles as restrictive for select to authenticated
  using ((select competitive_private.alpha_session_allowed()));
create policy alpha_worlds on public.worlds as restrictive for select to authenticated
  using ((select competitive_private.alpha_session_allowed()));
create policy alpha_members on public.world_members as restrictive for select to authenticated
  using ((select competitive_private.alpha_session_allowed()));
create policy alpha_empires on public.competitive_empires as restrictive for select to authenticated
  using ((select competitive_private.alpha_session_allowed()));
create policy alpha_plots on public.competitive_plots as restrictive for select to authenticated
  using ((select competitive_private.alpha_session_allowed()));

create or replace function competitive_private.require_profile()
returns uuid language plpgsql stable set search_path = ''
as $$
declare actor uuid := auth.uid();
begin
  if not competitive_private.alpha_allowed(actor) then
    raise exception 'This account is not approved for the private alpha.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.player_profiles p where p.id = actor) then
    raise exception 'Save a player profile first.' using errcode = '42501';
  end if;
  return actor;
end;
$$;

create or replace function public.save_player_profile(p_display_name text)
returns public.player_profiles language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  clean_name text := btrim(p_display_name);
  saved public.player_profiles;
begin
  if not competitive_private.alpha_allowed(actor) then
    raise exception 'This account is not approved for the private alpha.' using errcode = '42501';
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

-- Enable this as the Before User Created Auth hook in the hosted project.
create function public.alpha_before_user_created(event jsonb)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select case when (select not paused from competitive_private.alpha_settings where singleton) is true and (
    (select not required from competitive_private.alpha_settings where singleton) is true
    or exists (select 1 from competitive_private.alpha_testers
      where email = lower(btrim(event #>> '{user,email}'))))
    then '{}'::jsonb
    else jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Signups are limited to approved alpha testers.'))
  end;
$$;

-- This runs in its own short transaction so downstream validation failures still count.
create function competitive_private.admit_alpha_request(actor uuid, request_bucket text, require_alpha boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  maximum integer;
  window_now timestamptz;
  admitted integer;
begin
  if (select paused from competitive_private.alpha_settings where singleton) is true then return 'maintenance'; end if;
  if require_alpha and (select required from competitive_private.alpha_settings where singleton) is distinct from true then
    return 'configuration';
  end if;
  if not competitive_private.alpha_allowed(actor) then return 'denied'; end if;
  maximum := case request_bucket when 'economy' then 120 when 'read' then 30 when 'feedback' then 5 end;
  if maximum is null then raise exception 'Unknown request bucket.'; end if;
  window_now := date_trunc(case when request_bucket = 'feedback' then 'hour' else 'minute' end, clock_timestamp());

  insert into competitive_private.alpha_rate_windows as rate (actor_id, bucket, window_start, hits)
  values (actor, request_bucket, window_now, 1)
  on conflict (actor_id, bucket) do update
  set window_start = excluded.window_start,
      hits = case when rate.window_start < excluded.window_start then 1 else rate.hits + 1 end
  where rate.window_start < excluded.window_start or rate.hits < maximum
  returning hits into admitted;

  return case when admitted is null then 'limited' else 'allowed' end;
end;
$$;

create function competitive_private.submit_alpha_feedback(actor uuid, request uuid, kind text, detail text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare inserted uuid;
begin
  if not competitive_private.alpha_allowed(actor) then return null; end if;
  insert into competitive_private.alpha_feedback (actor_id, report_id, category, message)
    values (actor, request, kind, detail) on conflict do nothing returning report_id into inserted;
  if inserted is null then
    select report_id into inserted from competitive_private.alpha_feedback
      where actor_id = actor and report_id = request and category = kind and message = detail;
    if inserted is null then
      raise exception 'Feedback key was already used.' using errcode = '23505';
    end if;
  end if;
  return inserted;
end;
$$;

revoke all on function competitive_private.alpha_allowed(uuid), competitive_private.alpha_session_allowed(),
  competitive_private.admit_alpha_request(uuid, text, boolean),
  competitive_private.submit_alpha_feedback(uuid, uuid, text, text), public.alpha_before_user_created(jsonb)
  from public, anon, authenticated, competitive_engine;
grant execute on function competitive_private.alpha_session_allowed() to authenticated;
grant execute on function competitive_private.admit_alpha_request(uuid, text, boolean),
  competitive_private.submit_alpha_feedback(uuid, uuid, text, text) to competitive_engine;
grant execute on function public.alpha_before_user_created(jsonb) to supabase_auth_admin;

-- The database also guards previously built API versions during a rollback.
alter function competitive_private.lock_economy(uuid, uuid, uuid) rename to lock_economy_unchecked_alpha;
alter function competitive_private.commit_economy(uuid, uuid, bigint, jsonb, bigint, text[], jsonb, uuid, bytea, jsonb)
  rename to commit_economy_unchecked_alpha;
alter function competitive_private.lock_rankings(uuid, uuid) rename to lock_rankings_unchecked_alpha;
alter function competitive_private.visit_briefing(uuid, uuid) rename to visit_briefing_unchecked_alpha;
revoke all on function competitive_private.lock_economy_unchecked_alpha(uuid, uuid, uuid),
  competitive_private.commit_economy_unchecked_alpha(uuid, uuid, bigint, jsonb, bigint, text[], jsonb, uuid, bytea, jsonb),
  competitive_private.lock_rankings_unchecked_alpha(uuid, uuid), competitive_private.visit_briefing_unchecked_alpha(uuid, uuid)
  from public, anon, authenticated, competitive_engine;

create function competitive_private.assert_alpha_allowed(actor uuid)
returns void language plpgsql stable set search_path = ''
as $$
begin
  if not competitive_private.alpha_allowed(actor) then
    raise exception 'This account is not approved for the private alpha.' using errcode = '42501';
  end if;
end;
$$;

create function competitive_private.lock_economy(actor uuid, target_world uuid, request uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  perform competitive_private.assert_alpha_allowed(actor);
  return competitive_private.lock_economy_unchecked_alpha(actor, target_world, request);
end;
$$;

create function competitive_private.commit_economy(
  actor uuid, target_world uuid, expected_revision bigint, snapshot jsonb, net_worth bigint,
  plot_keys text[], journal jsonb, request uuid, digest bytea, response jsonb
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform competitive_private.assert_alpha_allowed(actor);
  perform competitive_private.commit_economy_unchecked_alpha(actor, target_world, expected_revision, snapshot,
    net_worth, plot_keys, journal, request, digest, response);
end;
$$;

create function competitive_private.lock_rankings(actor uuid, target_world uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  perform competitive_private.assert_alpha_allowed(actor);
  return competitive_private.lock_rankings_unchecked_alpha(actor, target_world);
end;
$$;

create function competitive_private.visit_briefing(actor uuid, target_world uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  perform competitive_private.assert_alpha_allowed(actor);
  return competitive_private.visit_briefing_unchecked_alpha(actor, target_world);
end;
$$;

revoke all on function competitive_private.assert_alpha_allowed(uuid), competitive_private.lock_economy(uuid, uuid, uuid),
  competitive_private.commit_economy(uuid, uuid, bigint, jsonb, bigint, text[], jsonb, uuid, bytea, jsonb),
  competitive_private.lock_rankings(uuid, uuid), competitive_private.visit_briefing(uuid, uuid)
  from public, anon, authenticated, competitive_engine;
grant execute on function competitive_private.lock_economy(uuid, uuid, uuid),
  competitive_private.commit_economy(uuid, uuid, bigint, jsonb, bigint, text[], jsonb, uuid, bytea, jsonb),
  competitive_private.lock_rankings(uuid, uuid), competitive_private.visit_briefing(uuid, uuid) to competitive_engine;
