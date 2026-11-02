-- Honest check-ins (D-125..D-129). Additive only.
--
-- Clients under-report slips (shame, weak memory, wanting to look good), so we capture what happened in the moment, and
-- keep it safe enough to be honest:
--
--  * quick_logs: ten seconds each evening. How training and eating went (on plan / mostly / off day), why, a short note.
--  * journal_entries: "Notes for my coach", any time.
--  * Both are SEALED from the coach until the client's check-in is submitted or due (or immediately, if the coach chose that
--    in settings), and either can be marked "Just for me", which the coach can never read, however the rule is set.
--  * Logging an off day changes no score, streak or milestone anywhere: nothing in the database reads these tables to
--    penalise anyone. The coach can see THAT a client logged (a count, below) but not what, until release.

-- ---------------------------------------------------------------------------------------------
-- The sealing rule (SECURITY DEFINER, reviewed in tests/rls/meta.test.ts). It returns only a boolean.
-- An entry is released when the coach chose "immediately", or when the first check-in due on or after the entry's day has
-- been submitted or has come due (in the coach's timezone).
-- ---------------------------------------------------------------------------------------------
create function app.journal_released(p_client uuid, p_created timestamptz) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.clients c
    join public.coach_settings s on s.coach_id = c.coach_id
    where c.id = p_client and s.journal_release = 'immediately'
  )
  or exists (
    select 1 from public.check_ins ci
    join public.clients c on c.id = ci.client_id
    join public.profiles p on p.id = c.coach_id
    where ci.client_id = p_client
      and ci.due_on >= (p_created at time zone coalesce(p.timezone, 'Australia/Sydney'))::date
      and (ci.state = 'submitted' or ci.due_on <= (now() at time zone coalesce(p.timezone, 'Australia/Sydney'))::date)
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------
create table public.quick_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  log_date date not null,
  training text check (training in ('on_plan', 'mostly', 'off')),
  nutrition text check (nutrition in ('on_plan', 'mostly', 'off')),
  reasons text[] not null default '{}'
    check (cardinality(reasons) <= 5 and reasons <@ array['stress', 'social_event', 'poor_sleep', 'travel', 'sick_injured', 'busy', 'cravings', 'low_motivation', 'other']::text[]),
  note text check (note is null or char_length(note) <= 500),
  visibility text not null default 'coach' check (visibility in ('coach', 'private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, log_date),
  check (training is not null or nutrition is not null)
);
create index quick_logs_client_idx on public.quick_logs (client_id, log_date desc);

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  visibility text not null default 'coach' check (visibility in ('coach', 'private')),
  themes text[] not null default '{}'
    check (cardinality(themes) <= 4 and themes <@ array['sleep', 'stress', 'injury', 'motivation', 'travel', 'hunger', 'social']::text[]),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index journal_entries_client_idx on public.journal_entries (client_id, created_at desc);

-- A flag can now come from a journal entry or a quick log as well as a check-in or a message.
alter table public.attention_flags drop constraint attention_flags_source_type_check;
alter table public.attention_flags add constraint attention_flags_source_type_check check (source_type in ('check_in', 'message', 'journal', 'quick_log'));

create trigger quick_logs_updated_at before update on public.quick_logs for each row execute function app.set_updated_at();
create trigger quick_logs_immutable before update on public.quick_logs for each row execute function app.immutable_columns('id', 'client_id', 'log_date', 'created_at');
create trigger journal_entries_updated_at before update on public.journal_entries for each row execute function app.set_updated_at();
create trigger journal_entries_immutable before update on public.journal_entries for each row execute function app.immutable_columns('id', 'client_id', 'created_at');

-- ---------------------------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------------------------
alter table public.quick_logs enable row level security;
alter table public.journal_entries enable row level security;

-- A client always reads their own. A coach reads only entries the client shared with them AND that have been released.
-- An entry marked "Just for me" matches neither coach condition, whatever the release rule says.
create policy quick_logs_select_client on public.quick_logs for select to authenticated using (app.is_client_self(client_id));
create policy quick_logs_select_coach on public.quick_logs for select to authenticated
  using (visibility = 'coach' and app.coach_owns_client(client_id) and app.journal_released(client_id, created_at));
create policy quick_logs_insert on public.quick_logs for insert to authenticated with check (app.is_client_self(client_id));
-- Once a coach could have read an entry, its content is a record: it can't be rewritten (a private one can always be changed).
-- A fifteen-minute window after writing it lets a typo be fixed even when the coach reads entries at once.
create policy quick_logs_update on public.quick_logs for update to authenticated
  using (app.is_client_self(client_id) and (visibility = 'private' or created_at > now() - interval '15 minutes' or not app.journal_released(client_id, created_at)))
  with check (app.is_client_self(client_id));
create policy quick_logs_delete on public.quick_logs for delete to authenticated
  using (app.is_client_self(client_id) and (visibility = 'private' or created_at > now() - interval '15 minutes' or not app.journal_released(client_id, created_at)));

create policy journal_select_client on public.journal_entries for select to authenticated using (app.is_client_self(client_id));
create policy journal_select_coach on public.journal_entries for select to authenticated
  using (visibility = 'coach' and app.coach_owns_client(client_id) and app.journal_released(client_id, created_at));
create policy journal_insert on public.journal_entries for insert to authenticated with check (app.is_client_self(client_id));
create policy journal_update on public.journal_entries for update to authenticated
  using (app.is_client_self(client_id) and (visibility = 'private' or created_at > now() - interval '15 minutes' or not app.journal_released(client_id, created_at)))
  with check (app.is_client_self(client_id));
create policy journal_delete on public.journal_entries for delete to authenticated
  using (app.is_client_self(client_id) and (visibility = 'private' or created_at > now() - interval '15 minutes' or not app.journal_released(client_id, created_at)));

-- ---------------------------------------------------------------------------------------------
-- What the coach may know before release: THAT a client logged, never what. Counts of days with a quick log that was
-- shared with the coach (a private one is not counted: its existence is the client's business). SECURITY INVOKER would not
-- see sealed rows, so this is a reviewed definer function in `app`, exposed through a thin invoker wrapper in `public`.
-- ---------------------------------------------------------------------------------------------
create function app.quick_log_activity(p_client_ids uuid[], p_from date) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('client_id', t.client_id, 'days_logged', t.days_logged, 'last_logged_on', t.last_logged_on) order by t.client_id), '[]'::jsonb)
  from (
    select q.client_id, count(*)::integer as days_logged, max(q.log_date) as last_logged_on
    from public.quick_logs q
    where q.client_id = any(p_client_ids) and q.log_date >= p_from and q.visibility = 'coach' and app.coach_owns_client(q.client_id)
    group by q.client_id
  ) t
$$;

create function public.quick_log_activity(p_client_ids uuid[], p_from date) returns jsonb
language sql stable
set search_path = ''
as $$ select app.quick_log_activity(p_client_ids, p_from) $$;

revoke execute on function app.quick_log_activity(uuid[], date) from public, anon;
grant execute on function app.quick_log_activity(uuid[], date) to authenticated, service_role;
revoke execute on function public.quick_log_activity(uuid[], date) from public, anon;
grant execute on function public.quick_log_activity(uuid[], date) to authenticated, service_role;
