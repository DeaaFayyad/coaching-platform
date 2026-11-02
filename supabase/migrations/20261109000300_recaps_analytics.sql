-- Recaps and engagement analytics (D-130..D-132). Additive only.
--
--  * recaps: generated at day 30 / 60 / 90 and then monthly. A DRAFT until the coach releases it; a client sees only released
--    ones. The numbers are computed by code and the coach can't edit them, only the words.
--  * recap_shares: one row each time a client shares a recap. The coach can count them and sees nothing else (not what
--    was included, not where it went).
--  * analytics_events: our own database only, no third-party tracker. Event names are a fixed list and the details can't
--    be free text, so nothing personal can be written here by accident.

create table public.recaps (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  coach_id uuid not null references public.coaches (id) on delete cascade,
  day_number int not null check (day_number > 0 and day_number % 30 = 0),
  period_start date not null,
  period_end date not null,
  stats jsonb not null default '{}'::jsonb check (jsonb_typeof(stats) = 'object' and pg_column_size(stats) < 20000),
  caption text not null default '' check (char_length(caption) <= 400),
  caption_ai boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'released', 'discarded')),
  released_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, day_number),
  check (status <> 'released' or released_at is not null)
);
create index recaps_coach_idx on public.recaps (coach_id, status, created_at desc);

create table public.recap_shares (
  id uuid primary key default gen_random_uuid(),
  recap_id uuid not null references public.recaps (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index recap_shares_recap_idx on public.recap_shares (recap_id);

create table public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  client_id uuid references public.clients (id) on delete cascade,
  name text not null check (name in (
    'hub_viewed', 'then_vs_now_viewed', 'milestone_seen', 'recap_generated', 'recap_released', 'recap_shared',
    'coach_congrats_sent', 'quick_log_completed', 'journal_entry_created', 'help_now_used', 'checkin_submitted', 'app_opened')),
  -- Small flat details such as {"specific": true}; never text a person wrote.
  props jsonb not null default '{}'::jsonb check (jsonb_typeof(props) = 'object' and pg_column_size(props) < 400),
  created_at timestamptz not null default now()
);
create index analytics_events_client_idx on public.analytics_events (client_id, created_at desc);
create index analytics_events_name_idx on public.analytics_events (name, created_at desc);

-- Same guard as weekly digests: stats and provenance are fixed; the coach edits words and releases (stamped by the database).
create function app.recaps_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;
  if (new.id, new.client_id, new.coach_id, new.day_number, new.period_start, new.period_end, new.stats, new.created_at, new.released_at)
     is distinct from
     (old.id, old.client_id, old.coach_id, old.day_number, old.period_start, old.period_end, old.stats, old.created_at, old.released_at) then
    raise exception 'only the wording and status of a recap can be changed' using errcode = '42501';
  end if;
  if old.status = 'released' and new.status = 'draft' then
    raise exception 'a released recap cannot go back to a draft' using errcode = '42501';
  end if;
  if old.status = 'released' and (new.caption, new.caption_ai) is distinct from (old.caption, old.caption_ai) then
    raise exception 'a released recap cannot be edited; discard it instead' using errcode = '42501';
  end if;
  if new.status = 'released' and old.status <> 'released' then
    new.released_at := now();
  end if;
  return new;
end
$$;

create trigger recaps_updated_at before update on public.recaps for each row execute function app.set_updated_at();
create trigger recaps_guard_trg before update on public.recaps for each row execute function app.recaps_guard();

alter table public.recaps enable row level security;
alter table public.recap_shares enable row level security;
alter table public.analytics_events enable row level security;

create policy recaps_select_coach on public.recaps for select to authenticated using (app.coach_owns_client(client_id));
create policy recaps_select_client on public.recaps for select to authenticated using (status = 'released' and app.is_client_self(client_id));
create policy recaps_insert on public.recaps for insert to authenticated
  with check (app.coach_owns_client(client_id) and coach_id = (select auth.uid()) and status = 'draft');
create policy recaps_update on public.recaps for update to authenticated
  using (app.coach_owns_client(client_id)) with check (app.coach_owns_client(client_id));
create policy recaps_delete on public.recaps for delete to authenticated
  using (app.coach_owns_client(client_id) and status <> 'released');

create policy recap_shares_select on public.recap_shares for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy recap_shares_insert on public.recap_shares for insert to authenticated
  with check (app.is_client_self(client_id) and exists (select 1 from public.recaps r where r.id = recap_id and r.client_id = recap_shares.client_id and r.status = 'released'));

-- A person records their own events. A client's events are about themselves; a coach's about a client they own.
create policy analytics_insert on public.analytics_events for insert to authenticated
  with check (user_id = (select auth.uid()) and (client_id is null or app.is_client_self(client_id) or app.coach_owns_client(client_id)));
create policy analytics_select on public.analytics_events for select to authenticated
  using (client_id is not null and app.coach_owns_client(client_id));
