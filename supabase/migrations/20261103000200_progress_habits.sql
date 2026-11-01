-- Phase 3b: progress (body metrics, private progress photos) and habits.
-- See PLAN.md sections 4, 5.4 and DECISIONS.md D-022, D-069..D-071.

create type public.photo_pose as enum ('front', 'side', 'back', 'other');
-- Water lives in the food diary (daily_logs.water_ml) and is shown as a built-in habit; D-070.
create type public.habit_kind as enum ('steps', 'sleep_hours', 'custom_check', 'custom_count');

-- ---------------------------------------------------------------------------------------------
-- Body metrics: weight and optional measurements, one row per client per day.
-- ---------------------------------------------------------------------------------------------
create table public.body_metrics (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  measured_on date not null,
  weight_kg numeric(5, 2) check (weight_kg between 20 and 400),
  body_fat_pct numeric(4, 1) check (body_fat_pct between 2 and 70),
  waist_cm numeric(5, 1) check (waist_cm between 30 and 300),
  hips_cm numeric(5, 1) check (hips_cm between 30 and 300),
  chest_cm numeric(5, 1) check (chest_cm between 30 and 300),
  arm_cm numeric(5, 1) check (arm_cm between 10 and 100),
  thigh_cm numeric(5, 1) check (thigh_cm between 20 and 150),
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, measured_on),
  check (num_nonnulls(weight_kg, body_fat_pct, waist_cm, hips_cm, chest_cm, arm_cm, thigh_cm) >= 1)
);

-- Progress photo metadata. The image lives in the private `progress-photos` bucket under {client_id}/...
create table public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  taken_on date not null,
  pose public.photo_pose not null default 'front',
  storage_path text not null unique,
  created_at timestamptz not null default now(),
  check (storage_path like client_id::text || '/%')
);
create index progress_photos_client_idx on public.progress_photos (client_id, taken_on desc);

-- ---------------------------------------------------------------------------------------------
-- Habits
-- ---------------------------------------------------------------------------------------------
create table public.habits (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kind public.habit_kind not null,
  target numeric(10, 2) check (target > 0 and target <= 1000000),
  unit text check (char_length(unit) <= 20),
  active boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, client_id)
);
create index habits_client_idx on public.habits (client_id);

create table public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null,
  client_id uuid not null,
  log_date date not null,
  value numeric(10, 2) not null check (value >= 0 and value <= 1000000),
  created_at timestamptz not null default now(),
  unique (habit_id, log_date),
  foreign key (habit_id, client_id) references public.habits (id, client_id) on delete cascade
);
create index habit_logs_client_idx on public.habit_logs (client_id, log_date desc);

-- ---------------------------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------------------------
create trigger body_metrics_updated_at before update on public.body_metrics for each row execute function app.set_updated_at();
create trigger habits_updated_at before update on public.habits for each row execute function app.set_updated_at();

create trigger body_metrics_immutable before update on public.body_metrics for each row execute function app.immutable_columns('id', 'client_id');
create trigger progress_photos_immutable before update on public.progress_photos
  for each row execute function app.immutable_columns('id', 'client_id', 'storage_path');
create trigger habits_immutable before update on public.habits for each row execute function app.immutable_columns('id', 'client_id');
create trigger habit_logs_immutable before update on public.habit_logs for each row execute function app.immutable_columns('id', 'client_id', 'habit_id');

-- ---------------------------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------------------------
alter table public.body_metrics enable row level security;
alter table public.progress_photos enable row level security;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;

create policy body_metrics_select on public.body_metrics for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy body_metrics_write on public.body_metrics for all to authenticated
  using (app.is_client_self(client_id)) with check (app.is_client_self(client_id));

create policy progress_photos_select on public.progress_photos for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy progress_photos_write on public.progress_photos for all to authenticated
  using (app.is_client_self(client_id)) with check (app.is_client_self(client_id));

-- Habits are set up by the coach or the client together; logging is the client's.
create policy habits_select on public.habits for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy habits_write on public.habits for all to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id))
  with check (app.is_client_self(client_id) or app.coach_owns_client(client_id));

create policy habit_logs_select on public.habit_logs for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy habit_logs_write on public.habit_logs for all to authenticated
  using (app.is_client_self(client_id)) with check (app.is_client_self(client_id));

-- ---------------------------------------------------------------------------------------------
-- Storage: private bucket for progress photos. Object names are `{client_id}/{file}`; the first folder
-- decides who may read (the client and their coach) and write (the client only).
-- ---------------------------------------------------------------------------------------------
-- Safe uuid extraction: a malformed folder name must mean "no access", not an error.
create function app.path_client_id(object_name text) returns uuid
language sql immutable
set search_path = ''
as $$
  select case
    when (storage.foldername(object_name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then ((storage.foldername(object_name))[1])::uuid
    else null
  end
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('progress-photos', 'progress-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy progress_photos_objects_select on storage.objects for select to authenticated
  using (bucket_id = 'progress-photos' and (app.is_client_self(app.path_client_id(name)) or app.coach_owns_client(app.path_client_id(name))));
create policy progress_photos_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'progress-photos' and app.is_client_self(app.path_client_id(name)));
create policy progress_photos_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'progress-photos' and app.is_client_self(app.path_client_id(name)));
