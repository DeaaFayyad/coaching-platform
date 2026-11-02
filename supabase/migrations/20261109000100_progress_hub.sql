-- Client Progress Hub (D-121..D-124). Additive only.
--
--  * hub_preferences: the client's main goal and the three headline metrics they care about. The coach sets defaults and
--    can change them; so can the client. `chosen_by` records who last changed them.
--  * milestones: facts found by code from a client's own history (a PR, the 50th workout, a good-weeks run). One row per
--    client per key, so a milestone can never be awarded twice. Written by the server only; the client may mark one seen,
--    the coach may mark one celebrated, and nothing else about it can change.
--  * hub_notes: a short personal note from the coach, shown on the client's hub.
--  * coach_settings.journal_release: when a coach may read what a client shares with them (see the next migration).

alter table public.coach_settings
  add column journal_release text not null default 'at_check_in' check (journal_release in ('at_check_in', 'immediately'));

create table public.hub_preferences (
  client_id uuid primary key references public.clients (id) on delete cascade,
  main_goal text check (main_goal is null or char_length(main_goal) <= 160),
  headline_metrics text[] not null default array['strength', 'consistency', 'body']::text[]
    check (cardinality(headline_metrics) <= 3 and headline_metrics <@ array['strength', 'consistency', 'body', 'nutrition', 'habits']::text[]),
  chosen_by text not null default 'coach' check (chosen_by in ('coach', 'client')),
  -- Local time of the evening nudge to fill in the quick log, and whether to send it at all.
  quick_log_time time not null default '19:30',
  quick_log_nudges boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  key text not null check (char_length(key) between 3 and 80),
  kind text not null check (kind in ('early', 'sessions', 'kg', 'streak', 'pr', 'checkpoint', 'comeback', 'checkins')),
  title text not null check (char_length(title) between 1 and 120),
  detail text not null default '' check (char_length(detail) <= 240),
  achieved_on date not null,
  seen_at timestamptz,
  celebrated_at timestamptz,
  created_at timestamptz not null default now(),
  unique (client_id, key)
);
create index milestones_client_idx on public.milestones (client_id, achieved_on desc);

create table public.hub_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  coach_id uuid not null references public.coaches (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 280),
  milestone_key text check (milestone_key is null or char_length(milestone_key) <= 80),
  created_at timestamptz not null default now()
);
create index hub_notes_client_idx on public.hub_notes (client_id, created_at desc);

-- ---------------------------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------------------------
-- Whoever changes the goal or metrics is recorded as having chosen them.
create function app.hub_preferences_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;
  if tg_op = 'INSERT' or (new.main_goal, new.headline_metrics) is distinct from (old.main_goal, old.headline_metrics) then
    new.chosen_by := case when app.my_role() = 'client' then 'client' else 'coach' end;
  end if;
  return new;
end
$$;

-- A client can only mark a milestone seen; a coach can only mark it celebrated; its content is fixed.
create function app.milestones_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;
  if (to_jsonb(new) - 'seen_at' - 'celebrated_at') is distinct from (to_jsonb(old) - 'seen_at' - 'celebrated_at') then
    raise exception 'a milestone cannot be edited' using errcode = '42501';
  end if;
  if app.my_role() = 'client' and new.celebrated_at is distinct from old.celebrated_at then
    raise exception 'only your coach can celebrate a milestone' using errcode = '42501';
  end if;
  if app.my_role() = 'coach' and new.seen_at is distinct from old.seen_at then
    raise exception 'only the client can mark a milestone seen' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger hub_preferences_updated_at before update on public.hub_preferences for each row execute function app.set_updated_at();
create trigger hub_preferences_immutable before update on public.hub_preferences for each row execute function app.immutable_columns('client_id');
create trigger hub_preferences_guard_trg before insert or update on public.hub_preferences for each row execute function app.hub_preferences_guard();
create trigger milestones_guard_trg before update on public.milestones for each row execute function app.milestones_guard();

-- ---------------------------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------------------------
alter table public.hub_preferences enable row level security;
alter table public.milestones enable row level security;
alter table public.hub_notes enable row level security;

create policy hub_preferences_select on public.hub_preferences for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy hub_preferences_insert on public.hub_preferences for insert to authenticated
  with check (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy hub_preferences_update on public.hub_preferences for update to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id))
  with check (app.is_client_self(client_id) or app.coach_owns_client(client_id));

-- No insert or delete policy on milestones: they are awarded by the server from the client's own history.
create policy milestones_select on public.milestones for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy milestones_update on public.milestones for update to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id))
  with check (app.is_client_self(client_id) or app.coach_owns_client(client_id));

create policy hub_notes_select on public.hub_notes for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy hub_notes_insert on public.hub_notes for insert to authenticated
  with check (app.coach_owns_client(client_id) and coach_id = (select auth.uid()));
create policy hub_notes_delete on public.hub_notes for delete to authenticated
  using (app.coach_owns_client(client_id) and coach_id = (select auth.uid()));
