-- Phase 2: training. Exercises, programs (weeks > days > exercises), workout logging, PR ledger.
-- See PLAN.md sections 4-5 and DECISIONS.md D-011, D-012, D-018, D-057..D-060.
--
-- Pattern recap
--  * Coach-owned, client-readable-when-assigned  (programs and their tree): coach RW, assigned client R.
--  * Client-owned, coach-readable (workout_sessions/sets, personal_records): client RW, coach R.
--  * Tree children carry `program_id` (composite FKs keep it consistent with the parent) so policies are a
--    single-column check through SECURITY DEFINER helpers.
--  * The three RPCs at the bottom are SECURITY INVOKER: RLS still decides what the caller may touch.

-- ---------------------------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------------------------
create type public.muscle_group as enum (
  'chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms',
  'quads', 'hamstrings', 'glutes', 'calves', 'core', 'full_body'
);
create type public.equipment_type as enum ('barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell', 'band', 'other');
create type public.program_status as enum ('active', 'completed', 'cancelled');
create type public.pr_type as enum ('max_weight', 'est_1rm', 'max_reps');

-- ---------------------------------------------------------------------------------------------
-- Exercises: built-in library (owner_coach_id is null) + each coach's custom exercises
-- ---------------------------------------------------------------------------------------------
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  owner_coach_id uuid references public.coaches (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  muscle_group public.muscle_group not null,
  equipment public.equipment_type not null default 'other',
  instructions text check (char_length(instructions) <= 2000),
  video_url text check (video_url ~* '^https://' and char_length(video_url) <= 300),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index exercises_builtin_name_key on public.exercises (lower(name)) where owner_coach_id is null;
create unique index exercises_coach_name_key on public.exercises (owner_coach_id, lower(name)) where owner_coach_id is not null;
create index exercises_owner_idx on public.exercises (owner_coach_id);

-- ---------------------------------------------------------------------------------------------
-- Programs. A template (is_template) has no client; assigning CLONES it into a client's own copy (D-011).
-- ---------------------------------------------------------------------------------------------
create table public.programs (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  client_id uuid references public.clients (id) on delete cascade,
  is_template boolean not null default true,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 1000),
  start_date date,
  -- 0 = Monday ... 6 = Sunday (matches lib/format/au weekdayMon0)
  schedule_weekdays smallint[] not null default '{}'
    check (cardinality(schedule_weekdays) <= 7 and schedule_weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  status public.program_status not null default 'active',
  source_program_id uuid references public.programs (id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((is_template and client_id is null) or (not is_template and client_id is not null))
);
create unique index programs_one_active_per_client on public.programs (client_id) where client_id is not null and status = 'active';
create index programs_coach_idx on public.programs (coach_id);
create index programs_client_idx on public.programs (client_id);

create table public.program_weeks (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  position int not null check (position >= 0),
  name text check (char_length(name) <= 60),
  unique (id, program_id),
  -- deferred so the builder can reorder (swap positions) inside one transaction
  constraint program_weeks_position_key unique (program_id, position) deferrable initially deferred
);

create table public.program_days (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null,
  week_id uuid not null,
  position int not null check (position >= 0),
  name text not null check (char_length(name) between 1 and 60),
  notes text not null default '' check (char_length(notes) <= 1000),
  unique (id, program_id),
  foreign key (week_id, program_id) references public.program_weeks (id, program_id) on delete cascade,
  constraint program_days_position_key unique (week_id, position) deferrable initially deferred
);

create table public.program_exercises (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null,
  day_id uuid not null,
  position int not null check (position >= 0),
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  sets int not null check (sets between 1 and 20),
  reps text not null check (char_length(reps) between 1 and 20), -- "8-10", "5", "AMRAP", "30s"
  target_load_kg numeric(6, 2) check (target_load_kg between 0 and 1000),
  target_rpe numeric(3, 1) check (target_rpe between 1 and 10),
  rest_seconds int check (rest_seconds between 0 and 1800),
  notes text not null default '' check (char_length(notes) <= 500),
  superset_group text check (char_length(superset_group) <= 10),
  foreign key (day_id, program_id) references public.program_days (id, program_id) on delete cascade,
  constraint program_exercises_position_key unique (day_id, position) deferrable initially deferred
);
create index program_exercises_exercise_idx on public.program_exercises (exercise_id);

-- ---------------------------------------------------------------------------------------------
-- Workout logging (client-owned)
-- ---------------------------------------------------------------------------------------------
create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  program_id uuid references public.programs (id) on delete set null,
  program_day_id uuid,
  title text not null default 'Workout' check (char_length(title) between 1 and 80),
  performed_on date not null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  notes text not null default '' check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, client_id),
  foreign key (program_day_id, program_id) references public.program_days (id, program_id) on delete set null (program_day_id)
);
create index workout_sessions_client_idx on public.workout_sessions (client_id, performed_on desc);

create table public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  client_id uuid not null,
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  program_exercise_id uuid references public.program_exercises (id) on delete set null,
  position int not null check (position >= 0), -- order of the exercise within the session
  set_number int not null check (set_number between 1 and 100),
  reps int check (reps between 0 and 500),
  weight_kg numeric(6, 2) check (weight_kg between 0 and 1000),
  rpe numeric(3, 1) check (rpe between 1 and 10),
  is_warmup boolean not null default false,
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  foreign key (session_id, client_id) references public.workout_sessions (id, client_id) on delete cascade
);
create index workout_sets_session_idx on public.workout_sets (session_id);
create index workout_sets_client_exercise_idx on public.workout_sets (client_id, exercise_id);

-- PR ledger. One row per (session, exercise, type); the first ever value is a baseline (not celebrated). D-018.
create table public.personal_records (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null,
  session_id uuid not null,
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  type public.pr_type not null,
  value numeric(8, 2) not null check (value >= 0),
  previous_value numeric(8, 2),
  is_baseline boolean not null default false,
  achieved_on date not null,
  created_at timestamptz not null default now(),
  foreign key (session_id, client_id) references public.workout_sessions (id, client_id) on delete cascade,
  unique (session_id, exercise_id, type)
);
create index personal_records_lookup_idx on public.personal_records (client_id, exercise_id, type);

-- ---------------------------------------------------------------------------------------------
-- RLS helpers
-- ---------------------------------------------------------------------------------------------
create function app.coach_owns_program(pid uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.programs p where p.id = pid and p.coach_id = (select auth.uid()))
$$;

create function app.can_read_program(pid uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.programs p
    where p.id = pid and (p.coach_id = (select auth.uid()) or app.is_client_self(p.client_id))
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------------------------
create trigger exercises_updated_at before update on public.exercises for each row execute function app.set_updated_at();
create trigger programs_updated_at before update on public.programs for each row execute function app.set_updated_at();
create trigger workout_sessions_updated_at before update on public.workout_sessions for each row execute function app.set_updated_at();

create trigger exercises_immutable before update on public.exercises
  for each row execute function app.immutable_columns('id', 'owner_coach_id');
create trigger programs_immutable before update on public.programs
  for each row execute function app.immutable_columns('id', 'coach_id', 'client_id', 'is_template', 'source_program_id');
create trigger program_weeks_immutable before update on public.program_weeks
  for each row execute function app.immutable_columns('id', 'program_id');
create trigger program_days_immutable before update on public.program_days
  for each row execute function app.immutable_columns('id', 'program_id');
create trigger program_exercises_immutable before update on public.program_exercises
  for each row execute function app.immutable_columns('id', 'program_id');
create trigger workout_sessions_immutable before update on public.workout_sessions
  for each row execute function app.immutable_columns('id', 'client_id');
create trigger workout_sets_immutable before update on public.workout_sets
  for each row execute function app.immutable_columns('id', 'client_id', 'session_id');
create trigger personal_records_immutable before update on public.personal_records
  for each row execute function app.immutable_columns('id', 'client_id', 'session_id');

-- ---------------------------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------------------------
alter table public.exercises enable row level security;
alter table public.programs enable row level security;
alter table public.program_weeks enable row level security;
alter table public.program_days enable row level security;
alter table public.program_exercises enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.workout_sets enable row level security;
alter table public.personal_records enable row level security;

-- exercises: the built-in library is visible to anyone with a profile; custom ones to their coach and
-- that coach's clients (so assigned programs render). Only a coach writes, and only their own.
create policy exercises_select on public.exercises for select to authenticated
  using (
    (owner_coach_id is null and app.my_role() is not null)
    or owner_coach_id = (select auth.uid())
    or app.is_client_of_coach(owner_coach_id)
  );
create policy exercises_insert on public.exercises for insert to authenticated
  with check (owner_coach_id = (select auth.uid()));
create policy exercises_update on public.exercises for update to authenticated
  using (owner_coach_id = (select auth.uid()))
  with check (owner_coach_id = (select auth.uid()));
create policy exercises_delete on public.exercises for delete to authenticated
  using (owner_coach_id = (select auth.uid()));

-- programs
create policy programs_select on public.programs for select to authenticated
  using (coach_id = (select auth.uid()) or app.is_client_self(client_id));
create policy programs_insert on public.programs for insert to authenticated
  with check (coach_id = (select auth.uid()) and (client_id is null or app.coach_owns_client(client_id)));
create policy programs_update on public.programs for update to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()) and (client_id is null or app.coach_owns_client(client_id)));
create policy programs_delete on public.programs for delete to authenticated
  using (coach_id = (select auth.uid()));

-- program tree: readable by whoever can read the program, writable only by the owning coach
create policy program_weeks_select on public.program_weeks for select to authenticated using (app.can_read_program(program_id));
create policy program_weeks_write on public.program_weeks for all to authenticated
  using (app.coach_owns_program(program_id)) with check (app.coach_owns_program(program_id));

create policy program_days_select on public.program_days for select to authenticated using (app.can_read_program(program_id));
create policy program_days_write on public.program_days for all to authenticated
  using (app.coach_owns_program(program_id)) with check (app.coach_owns_program(program_id));

create policy program_exercises_select on public.program_exercises for select to authenticated using (app.can_read_program(program_id));
create policy program_exercises_write on public.program_exercises for all to authenticated
  using (app.coach_owns_program(program_id)) with check (app.coach_owns_program(program_id));

-- workout logging: the client writes, their coach reads
create policy workout_sessions_select on public.workout_sessions for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy workout_sessions_insert on public.workout_sessions for insert to authenticated
  with check (app.is_client_self(client_id) and (program_id is null or app.can_read_program(program_id)));
create policy workout_sessions_update on public.workout_sessions for update to authenticated
  using (app.is_client_self(client_id))
  with check (app.is_client_self(client_id) and (program_id is null or app.can_read_program(program_id)));
create policy workout_sessions_delete on public.workout_sessions for delete to authenticated
  using (app.is_client_self(client_id));

create policy workout_sets_select on public.workout_sets for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy workout_sets_write on public.workout_sets for all to authenticated
  using (app.is_client_self(client_id)) with check (app.is_client_self(client_id));

create policy personal_records_select on public.personal_records for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy personal_records_write on public.personal_records for all to authenticated
  using (app.is_client_self(client_id)) with check (app.is_client_self(client_id));

-- ---------------------------------------------------------------------------------------------
-- RPC: clone a program (assign a template to a client, or duplicate / save-as-template).
--   p_target_client => the clone is that client's own program (is_template = false) and any active
--   program they had is completed. p_target_client null => the clone is a template.
-- SECURITY INVOKER: the caller must own the source (checked) and RLS still guards every insert.
-- ---------------------------------------------------------------------------------------------
create function public.clone_program(
  p_source uuid,
  p_name text,
  p_target_client uuid default null,
  p_start_date date default null,
  p_weekdays smallint[] default null
) returns uuid
language plpgsql
set search_path = ''
as $$
declare
  src public.programs;
  new_id uuid := gen_random_uuid();
  w record;
  d record;
  new_week uuid;
  new_day uuid;
begin
  select * into src from public.programs where id = p_source and coach_id = (select auth.uid());
  if not found then
    raise exception 'program not found' using errcode = '42501';
  end if;

  if p_target_client is not null then
    if not app.coach_owns_client(p_target_client) then
      raise exception 'client not found' using errcode = '42501';
    end if;
    update public.programs set status = 'completed' where client_id = p_target_client and status = 'active';
  end if;

  insert into public.programs (id, coach_id, client_id, is_template, name, description, start_date, schedule_weekdays, status, source_program_id)
  values (
    new_id, src.coach_id, p_target_client, p_target_client is null,
    coalesce(nullif(trim(p_name), ''), src.name), src.description,
    case when p_target_client is null then null else p_start_date end,
    coalesce(p_weekdays, src.schedule_weekdays), 'active', src.id
  );

  for w in select * from public.program_weeks where program_id = src.id order by position loop
    new_week := gen_random_uuid();
    insert into public.program_weeks (id, program_id, position, name) values (new_week, new_id, w.position, w.name);
    for d in select * from public.program_days where week_id = w.id order by position loop
      new_day := gen_random_uuid();
      insert into public.program_days (id, program_id, week_id, position, name, notes)
      values (new_day, new_id, new_week, d.position, d.name, d.notes);
      insert into public.program_exercises (id, program_id, day_id, position, exercise_id, sets, reps, target_load_kg, target_rpe, rest_seconds, notes, superset_group)
      select gen_random_uuid(), new_id, new_day, e.position, e.exercise_id, e.sets, e.reps, e.target_load_kg, e.target_rpe, e.rest_seconds, e.notes, e.superset_group
      from public.program_exercises e where e.day_id = d.id;
    end loop;
  end loop;

  return new_id;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- RPC: save the whole builder tree atomically (D-012). The payload carries client-generated UUIDs;
-- rows are upserted by id and anything missing from the payload is deleted, so ids stay stable and
-- logged sets keep their program_exercise_id links (ON DELETE SET NULL for removed exercises).
-- ---------------------------------------------------------------------------------------------
create function public.save_program_tree(p jsonb) returns void
language plpgsql
set search_path = ''
as $$
declare
  pid uuid := (p ->> 'id')::uuid;
begin
  if jsonb_typeof(p -> 'weeks') is distinct from 'array' or jsonb_array_length(p -> 'weeks') not between 1 and 52 then
    raise exception 'a program needs between 1 and 52 weeks' using errcode = '22023';
  end if;

  update public.programs set
    name = p ->> 'name',
    description = coalesce(p ->> 'description', ''),
    schedule_weekdays = coalesce(array(select jsonb_array_elements_text(p -> 'schedule_weekdays'))::smallint[], '{}')
  where id = pid and coach_id = (select auth.uid());
  if not found then
    raise exception 'program not found' using errcode = '42501';
  end if;

  -- Every referenced exercise must be one the caller can see (their own or built-in).
  if exists (
    select 1
    from jsonb_array_elements(p -> 'weeks') w,
         jsonb_array_elements(w -> 'days') d,
         jsonb_array_elements(d -> 'exercises') e
    where not exists (select 1 from public.exercises x where x.id = (e ->> 'exercise_id')::uuid)
  ) then
    raise exception 'unknown exercise' using errcode = '22023';
  end if;

  delete from public.program_exercises where program_id = pid and id not in (
    select (e ->> 'id')::uuid
    from jsonb_array_elements(p -> 'weeks') w, jsonb_array_elements(w -> 'days') d, jsonb_array_elements(d -> 'exercises') e
  );
  delete from public.program_days where program_id = pid and id not in (
    select (d ->> 'id')::uuid from jsonb_array_elements(p -> 'weeks') w, jsonb_array_elements(w -> 'days') d
  );
  delete from public.program_weeks where program_id = pid and id not in (
    select (w ->> 'id')::uuid from jsonb_array_elements(p -> 'weeks') w
  );

  insert into public.program_weeks (id, program_id, position, name)
  select (w ->> 'id')::uuid, pid, (ord - 1)::int, nullif(w ->> 'name', '')
  from jsonb_array_elements(p -> 'weeks') with ordinality as t(w, ord)
  on conflict (id) do update set position = excluded.position, name = excluded.name
  where public.program_weeks.program_id = pid;

  insert into public.program_days (id, program_id, week_id, position, name, notes)
  select (d ->> 'id')::uuid, pid, (w ->> 'id')::uuid, (dord - 1)::int, d ->> 'name', coalesce(d ->> 'notes', '')
  from jsonb_array_elements(p -> 'weeks') with ordinality as wt(w, word)
  cross join lateral jsonb_array_elements(w -> 'days') with ordinality as dt(d, dord)
  on conflict (id) do update set week_id = excluded.week_id, position = excluded.position, name = excluded.name, notes = excluded.notes
  where public.program_days.program_id = pid;

  insert into public.program_exercises (id, program_id, day_id, position, exercise_id, sets, reps, target_load_kg, target_rpe, rest_seconds, notes, superset_group)
  select
    (e ->> 'id')::uuid, pid, (d ->> 'id')::uuid, (eord - 1)::int, (e ->> 'exercise_id')::uuid,
    (e ->> 'sets')::int, e ->> 'reps',
    nullif(e ->> 'target_load_kg', '')::numeric, nullif(e ->> 'target_rpe', '')::numeric, nullif(e ->> 'rest_seconds', '')::int,
    coalesce(e ->> 'notes', ''), nullif(e ->> 'superset_group', '')
  from jsonb_array_elements(p -> 'weeks') with ordinality as wt(w, word)
  cross join lateral jsonb_array_elements(w -> 'days') with ordinality as dt(d, dord)
  cross join lateral jsonb_array_elements(d -> 'exercises') with ordinality as et(e, eord)
  on conflict (id) do update set
    day_id = excluded.day_id, position = excluded.position, exercise_id = excluded.exercise_id, sets = excluded.sets,
    reps = excluded.reps, target_load_kg = excluded.target_load_kg, target_rpe = excluded.target_rpe,
    rest_seconds = excluded.rest_seconds, notes = excluded.notes, superset_group = excluded.superset_group
  where public.program_exercises.program_id = pid;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- RPC: finish a workout atomically. Replaces the session's sets and PR rows and marks it complete.
-- Personal records are computed by server code from the PR ledger (lib/training/pr.ts), never trusted
-- from the browser. Only the owning client can save: a coach can read but the UPDATE touches 0 rows.
-- ---------------------------------------------------------------------------------------------
create function public.save_workout(p_session_id uuid, p_notes text, p_sets jsonb, p_prs jsonb) returns void
language plpgsql
set search_path = ''
as $$
declare
  cid uuid;
  performed date;
begin
  if jsonb_typeof(p_sets) is distinct from 'array' or jsonb_array_length(p_sets) > 500 then
    raise exception 'too many sets' using errcode = '22023';
  end if;

  select s.client_id, s.performed_on into cid, performed from public.workout_sessions s where s.id = p_session_id;
  if cid is null then
    raise exception 'session not found' using errcode = '42501';
  end if;

  update public.workout_sessions
  set notes = coalesce(p_notes, ''), completed_at = coalesce(completed_at, now())
  where id = p_session_id and app.is_client_self(client_id);
  if not found then
    raise exception 'session not found' using errcode = '42501';
  end if;

  delete from public.workout_sets where session_id = p_session_id;
  insert into public.workout_sets (session_id, client_id, exercise_id, program_exercise_id, position, set_number, reps, weight_kg, rpe, is_warmup, note)
  select
    p_session_id, cid, (x ->> 'exercise_id')::uuid, pe.id,
    (x ->> 'position')::int, (x ->> 'set_number')::int,
    nullif(x ->> 'reps', '')::int, nullif(x ->> 'weight_kg', '')::numeric, nullif(x ->> 'rpe', '')::numeric,
    coalesce((x ->> 'is_warmup')::boolean, false), coalesce(x ->> 'note', '')
  from jsonb_array_elements(p_sets) x
  -- a program exercise the coach has since removed simply becomes an unlinked set
  left join public.program_exercises pe on pe.id = nullif(x ->> 'program_exercise_id', '')::uuid;

  delete from public.personal_records where session_id = p_session_id;
  insert into public.personal_records (client_id, session_id, exercise_id, type, value, previous_value, is_baseline, achieved_on)
  select cid, p_session_id, (x ->> 'exercise_id')::uuid, (x ->> 'type')::public.pr_type,
         (x ->> 'value')::numeric, nullif(x ->> 'previous_value', '')::numeric, coalesce((x ->> 'is_baseline')::boolean, false), performed
  from jsonb_array_elements(coalesce(p_prs, '[]'::jsonb)) x;
end
$$;

-- RPCs are for signed-in users only.
revoke execute on function public.clone_program(uuid, text, uuid, date, smallint[]) from public, anon;
revoke execute on function public.save_program_tree(jsonb) from public, anon;
revoke execute on function public.save_workout(uuid, text, jsonb, jsonb) from public, anon;
grant execute on function public.clone_program(uuid, text, uuid, date, smallint[]) to authenticated, service_role;
grant execute on function public.save_program_tree(jsonb) to authenticated, service_role;
grant execute on function public.save_workout(uuid, text, jsonb, jsonb) to authenticated, service_role;
