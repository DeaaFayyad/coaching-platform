-- The full exercise library (PLAN-v3 Part 3). Additive: new columns with defaults, three new tables, one public bucket.
--
--  * exercises gains a TYPE (how a set of it is logged: weight and reps, bodyweight reps, duration, ...), where it came from
--    (`source`, `license`, `external_id`), friendly alternative names, muscles in finer detail, steps and optional images.
--  * Existing exercises, programs, sessions and PR history are untouched: every existing exercise keeps its id, and an
--    existing bodyweight exercise keeps behaving as bodyweight (its type is set from its equipment).
--  * exercise_import_map links an imported exercise's id in the open dataset to ours, so re-running the import changes nothing
--    and never creates a duplicate of one of the 105 built-ins. Service role only.
--  * exercise_favourites (own rows), exercise_coach_notes (a coach's own cues and video link for ANY exercise, shown to their
--    clients) and exercise_requests (the "please add this exercise" to-do list for whoever runs the platform).

create type public.exercise_type as enum (
  'weight_reps',         -- barbell bench press: kg and reps
  'bodyweight_reps',     -- push-up: reps
  'weighted_bodyweight', -- weighted pull-up: added kg and reps
  'assisted_bodyweight', -- assisted pull-up: assistance kg and reps (less assistance is better)
  'duration',            -- plank: time
  'distance_duration',   -- run: distance and time
  'weight_duration'      -- farmer's carry: kg and time
);

alter table public.exercises
  add column exercise_type public.exercise_type not null default 'weight_reps',
  add column source text not null default 'builtin',
  add column license text,
  add column external_id text,
  add column aliases text[] not null default '{}',
  add column level text,
  add column category text,
  add column force text,
  add column mechanic text,
  add column primary_muscles text[] not null default '{}',
  add column secondary_muscles text[] not null default '{}',
  add column equipment_detail text,
  add column steps text[] not null default '{}',
  add column images text[] not null default '{}';

update public.exercises set source = 'coach' where owner_coach_id is not null;
update public.exercises set exercise_type = 'bodyweight_reps' where equipment = 'bodyweight';
update public.exercises set exercise_type = 'duration' where owner_coach_id is null and lower(name) in ('plank', 'side plank', 'hollow hold');

alter table public.exercises
  add constraint exercises_source_check check (source in ('builtin', 'free-exercise-db', 'coach')),
  -- Only the platform's own library carries a library source; a coach's exercise is always theirs.
  add constraint exercises_source_owner_check check ((owner_coach_id is null) = (source <> 'coach')),
  add constraint exercises_level_check check (level is null or level in ('beginner', 'intermediate', 'expert')),
  add constraint exercises_force_check check ("force" is null or "force" in ('push', 'pull', 'static')),
  add constraint exercises_mechanic_check check (mechanic is null or mechanic in ('compound', 'isolation')),
  add constraint exercises_aliases_check check (cardinality(aliases) <= 20),
  add constraint exercises_steps_check check (cardinality(steps) <= 40),
  add constraint exercises_images_check check (cardinality(images) <= 6),
  add constraint exercises_muscles_check check (
    primary_muscles <@ array['quads', 'hamstrings', 'glutes', 'calves', 'chest', 'lats', 'mid_back', 'lower_back', 'traps', 'shoulders', 'biceps', 'triceps', 'forearms', 'abs', 'adductors', 'abductors', 'neck']::text[]
    and secondary_muscles <@ array['quads', 'hamstrings', 'glutes', 'calves', 'chest', 'lats', 'mid_back', 'lower_back', 'traps', 'shoulders', 'biceps', 'triceps', 'forearms', 'abs', 'adductors', 'abductors', 'neck']::text[]
  );

-- A coach's own exercise is always theirs, whatever the insert said: the platform's source, licence and external id are never
-- something a coach can claim.
create function app.exercises_set_source() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_coach_id is not null then
    new.source := 'coach';
    new.license := null;
    new.external_id := null;
  end if;
  return new;
end
$$;
create trigger exercises_set_source before insert or update on public.exercises for each row execute function app.exercises_set_source();

create unique index exercises_source_external_key on public.exercises (source, external_id) where external_id is not null;
create index exercises_type_idx on public.exercises (exercise_type);

-- ---------------------------------------------------------------------------------------------
-- exercise_import_map: server-side bookkeeping for the import. RLS on, no policies: nobody signed in can read or write it.
-- ---------------------------------------------------------------------------------------------
create table public.exercise_import_map (
  source text not null,
  external_id text not null,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  imported_at timestamptz not null default now(),
  primary key (source, external_id)
);
create index exercise_import_map_exercise_idx on public.exercise_import_map (exercise_id);
alter table public.exercise_import_map enable row level security;

-- ---------------------------------------------------------------------------------------------
-- exercise_favourites: a person's own starred exercises (a client's or a coach's).
-- ---------------------------------------------------------------------------------------------
create table public.exercise_favourites (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, exercise_id)
);
alter table public.exercise_favourites enable row level security;
create policy exercise_favourites_select on public.exercise_favourites for select to authenticated using (profile_id = (select auth.uid()));
-- The exercise must be one the person can see: the subquery runs under their own row-level security.
create policy exercise_favourites_insert on public.exercise_favourites for insert to authenticated
  with check (profile_id = (select auth.uid()) and exists (select 1 from public.exercises e where e.id = exercise_id));
create policy exercise_favourites_delete on public.exercise_favourites for delete to authenticated using (profile_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- exercise_coach_notes: a coach's own cues and demo-video link for any exercise, built-in or theirs. Their clients read it.
-- ---------------------------------------------------------------------------------------------
create table public.exercise_coach_notes (
  coach_id uuid not null references public.coaches (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  cues text not null default '' check (char_length(cues) <= 2000),
  video_url text check (video_url is null or (video_url ~* '^https://' and char_length(video_url) <= 300)),
  updated_at timestamptz not null default now(),
  primary key (coach_id, exercise_id)
);
create trigger exercise_coach_notes_updated_at before update on public.exercise_coach_notes for each row execute function app.set_updated_at();
create trigger exercise_coach_notes_immutable before update on public.exercise_coach_notes for each row execute function app.immutable_columns('coach_id', 'exercise_id');
alter table public.exercise_coach_notes enable row level security;
create policy exercise_coach_notes_select on public.exercise_coach_notes for select to authenticated
  using (coach_id = (select auth.uid()) or app.is_client_of_coach(coach_id));
create policy exercise_coach_notes_write on public.exercise_coach_notes for all to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()) and exists (select 1 from public.exercises e where e.id = exercise_id));

-- ---------------------------------------------------------------------------------------------
-- exercise_requests: "please add this exercise". A coach writes and reads their own; whoever runs the platform reads them all
-- as the service role (Supabase table editor) and marks them done.
-- ---------------------------------------------------------------------------------------------
create table public.exercise_requests (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  note text not null default '' check (char_length(note) <= 500),
  status text not null default 'open' check (status in ('open', 'done', 'declined')),
  created_at timestamptz not null default now()
);
create index exercise_requests_status_idx on public.exercise_requests (status, created_at);
alter table public.exercise_requests enable row level security;
create policy exercise_requests_select on public.exercise_requests for select to authenticated using (coach_id = (select auth.uid()));
create policy exercise_requests_insert on public.exercise_requests for insert to authenticated with check (coach_id = (select auth.uid()) and status = 'open');
create policy exercise_requests_delete on public.exercise_requests for delete to authenticated using (coach_id = (select auth.uid()) and status = 'open');

-- ---------------------------------------------------------------------------------------------
-- exercise-images: a PUBLIC bucket, because these are the platform's own reference pictures (not anyone's personal data).
-- Only the service role writes to it (the import script, and only with --images). Empty until then.
-- ---------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exercise-images', 'exercise-images', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
