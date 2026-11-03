-- v3 Part 6 extras (PLAN-v3). Additive.
--
--  * session_reactions / session_comments: a coach (or the client, in reply) reacts to or comments on a finished workout, or on one of
--    its personal bests. A fixed set of reactions, short comments, seen by the client and their own coach only.
--  * progression_decisions: which "ready to add weight?" suggestions a coach approved or dismissed (the suggestions themselves are
--    worked out from the client's sets; the coach approves every one).
--  * request_submission_notes: a coach's timestamped notes on a form-check video, read by the client.
--  * readiness_checks: three optional taps before a workout (sleep, soreness, energy). Never required, never a score.
--  * hub_preferences.training_time_nudge: the client's own opt-in for one quiet nudge near their usual training time (off by default).

-- ---------------------------------------------------------------------------------------------
-- Reactions and comments on a workout (or one of its records)
-- ---------------------------------------------------------------------------------------------
create table public.session_reactions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null,
  session_id uuid not null,
  record_id uuid references public.personal_records (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  author_role text not null check (author_role in ('coach', 'client')),
  reaction text not null check (reaction in ('thumbs_up', 'fire', 'strong', 'clap')),
  created_at timestamptz not null default now(),
  foreign key (session_id, client_id) references public.workout_sessions (id, client_id) on delete cascade
);
create unique index session_reactions_unique on public.session_reactions (session_id, author_id, reaction, coalesce(record_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index session_reactions_session_idx on public.session_reactions (session_id);
alter table public.session_reactions enable row level security;
create policy session_reactions_select on public.session_reactions for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy session_reactions_insert on public.session_reactions for insert to authenticated
  with check (
    author_id = (select auth.uid()) and author_role = app.my_role()::text
    and ((author_role = 'client' and app.is_client_self(client_id)) or (author_role = 'coach' and app.coach_owns_client(client_id)))
    and exists (select 1 from public.workout_sessions s where s.id = session_id and s.client_id = session_reactions.client_id and s.completed_at is not null)
  );
create policy session_reactions_delete on public.session_reactions for delete to authenticated
  using (author_id = (select auth.uid()));

create table public.session_comments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null,
  session_id uuid not null,
  record_id uuid references public.personal_records (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  author_role text not null check (author_role in ('coach', 'client')),
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  foreign key (session_id, client_id) references public.workout_sessions (id, client_id) on delete cascade
);
create index session_comments_session_idx on public.session_comments (session_id, created_at);
alter table public.session_comments enable row level security;
create policy session_comments_select on public.session_comments for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy session_comments_insert on public.session_comments for insert to authenticated
  with check (
    author_id = (select auth.uid()) and author_role = app.my_role()::text
    and ((author_role = 'client' and app.is_client_self(client_id)) or (author_role = 'coach' and app.coach_owns_client(client_id)))
    and exists (select 1 from public.workout_sessions s where s.id = session_id and s.client_id = session_comments.client_id and s.completed_at is not null)
  );
create policy session_comments_delete on public.session_comments for delete to authenticated
  using (author_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- Progression suggestions the coach has acted on (so a dismissed one does not come back)
-- ---------------------------------------------------------------------------------------------
create table public.progression_decisions (
  coach_id uuid not null references public.coaches (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 120),
  decision text not null check (decision in ('approved', 'dismissed')),
  created_at timestamptz not null default now(),
  primary key (client_id, key)
);
alter table public.progression_decisions enable row level security;
create policy progression_decisions_all on public.progression_decisions for all to authenticated
  using (coach_id = (select auth.uid()) and app.coach_owns_client(client_id))
  with check (coach_id = (select auth.uid()) and app.coach_owns_client(client_id));

-- ---------------------------------------------------------------------------------------------
-- A coach's timestamped notes on a form-check video
-- ---------------------------------------------------------------------------------------------
create table public.request_submission_notes (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.request_submissions (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  at_seconds numeric(6, 1) not null check (at_seconds between 0 and 600),
  body text not null check (char_length(btrim(body)) between 1 and 300),
  created_at timestamptz not null default now()
);
create index request_submission_notes_idx on public.request_submission_notes (submission_id, at_seconds);
alter table public.request_submission_notes enable row level security;
create policy request_submission_notes_select on public.request_submission_notes for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
-- Only a coach writes them, only on a finished video of their own client.
create policy request_submission_notes_insert on public.request_submission_notes for insert to authenticated
  with check (
    author_id = (select auth.uid()) and app.coach_owns_client(client_id)
    and exists (select 1 from public.request_submissions s where s.id = submission_id and s.client_id = request_submission_notes.client_id and s.status = 'uploaded' and s.kind = 'video')
  );
create policy request_submission_notes_delete on public.request_submission_notes for delete to authenticated
  using (author_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- Readiness: three optional taps before a workout. 1 = lowest, 3 = highest; no score is ever made from them.
-- ---------------------------------------------------------------------------------------------
create table public.readiness_checks (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  check_date date not null,
  sleep smallint not null check (sleep between 1 and 3),
  soreness smallint not null check (soreness between 1 and 3),
  energy smallint not null check (energy between 1 and 3),
  created_at timestamptz not null default now(),
  unique (client_id, check_date)
);
alter table public.readiness_checks enable row level security;
create policy readiness_checks_select on public.readiness_checks for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy readiness_checks_write on public.readiness_checks for all to authenticated
  using (app.is_client_self(client_id)) with check (app.is_client_self(client_id));

-- ---------------------------------------------------------------------------------------------
-- One quiet nudge near their usual training time: the client's own choice, off until they turn it on
-- ---------------------------------------------------------------------------------------------
alter table public.hub_preferences add column training_time_nudge boolean not null default false;
