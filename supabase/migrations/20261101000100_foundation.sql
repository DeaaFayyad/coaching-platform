-- Foundation: shared helpers, identity & tenancy (profiles, coaches, clients, client_private), invites.
-- RLS policies live next to their tables. See PLAN.md section 5 and DECISIONS.md D-007..D-010.
--
-- Conventions
--  * `app` schema holds RLS helper functions. It is not exposed through the Supabase API.
--  * Helper functions that read tables are SECURITY DEFINER with an empty search_path so policies can
--    consult `clients`/`profiles` without recursive RLS. NEVER call app.is_service() from a definer
--    function: inside one, current_user is the function owner, not the caller.
--  * Policies are always `TO authenticated`. `anon` gets no table privileges at all.

create schema if not exists app;
grant usage on schema app to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------------------------
create type public.user_role as enum ('coach', 'client');
create type public.client_status as enum ('active', 'paused', 'archived');
create type public.goal_type as enum ('lose', 'gain', 'maintain', 'performance');

-- ---------------------------------------------------------------------------------------------
-- Generic trigger helpers (no table dependencies)
-- ---------------------------------------------------------------------------------------------
create function app.is_service() returns boolean
language sql stable
as $$
  select current_user in ('postgres', 'service_role', 'supabase_admin')
$$;

create function app.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end
$$;

-- Usage: create trigger ... before update on t for each row execute function app.immutable_columns('col_a', 'col_b');
-- Server-side (service role / migrations) may change anything; everyone else cannot touch these columns.
create function app.immutable_columns() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  col text;
begin
  if app.is_service() then
    return new;
  end if;
  foreach col in array tg_argv loop
    if (to_jsonb(new) -> col) is distinct from (to_jsonb(old) -> col) then
      raise exception 'column "%" of table "%" cannot be modified', col, tg_table_name
        using errcode = '42501';
    end if;
  end loop;
  return new;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

-- One row per signed-in person. Created ONLY by server code (service role); never from user_metadata.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null,
  full_name text not null check (char_length(full_name) between 1 and 120),
  email text not null,
  timezone text not null default 'Australia/Sydney',
  email_notifications boolean not null default true,
  privacy_notice_version text,
  consented_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Brand fields the client-facing view needs. (AI limits etc. live in a coach-only table added later.)
create table public.coaches (
  id uuid primary key references public.profiles (id) on delete cascade,
  business_name text check (char_length(business_name) <= 120),
  brand_colour text not null default '#0f766e' check (brand_colour ~ '^#[0-9a-fA-F]{6}$'),
  logo_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A coach's client. Exists before the person accepts their invite (profile_id is null until then).
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  profile_id uuid unique references public.profiles (id) on delete set null,
  full_name text not null check (char_length(full_name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254),
  status public.client_status not null default 'active',
  goal_text text check (char_length(goal_text) <= 500),
  goal_type public.goal_type not null default 'maintain',
  start_date date not null default current_date,
  height_cm numeric(4, 1) check (height_cm between 80 and 250),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index clients_coach_email_key on public.clients (coach_id, lower(email));
create index clients_coach_id_idx on public.clients (coach_id);

-- Coach-only data about a client. Kept apart from `clients` because RLS is per row: anything in a row
-- the client can read, the client can read. (D-008)
create table public.client_private (
  client_id uuid primary key references public.clients (id) on delete cascade,
  notes text not null default '' check (char_length(notes) <= 20000),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  renewal_date date,
  ai_excluded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Single-use invite links. Only the sha256 of the token is stored; acceptance runs server-side.
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  coach_id uuid not null references public.coaches (id) on delete cascade,
  email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index invites_client_id_idx on public.invites (client_id);
create index invites_coach_id_idx on public.invites (coach_id);

-- ---------------------------------------------------------------------------------------------
-- RLS helper functions (read tables, so they come after them)
-- ---------------------------------------------------------------------------------------------
create function app.my_role() returns public.user_role
language sql stable security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = (select auth.uid())
$$;

create function app.is_coach() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select p.role = 'coach' from public.profiles p where p.id = (select auth.uid())), false)
$$;

create function app.my_client_id() returns uuid
language sql stable security definer
set search_path = ''
as $$
  select c.id from public.clients c where c.profile_id = (select auth.uid()) limit 1
$$;

create function app.coach_owns_client(cid uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.clients c where c.id = cid and c.coach_id = (select auth.uid())
  )
$$;

create function app.is_client_self(cid uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.clients c where c.id = cid and c.profile_id = (select auth.uid())
  )
$$;

-- Is profile `pid` one of the current coach's linked clients?
create function app.is_coach_of_profile(pid uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.clients c where c.profile_id = pid and c.coach_id = (select auth.uid())
  )
$$;

-- Is `coach` the coach of the current (client) user?
create function app.is_client_of_coach(coach uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.clients c where c.coach_id = coach and c.profile_id = (select auth.uid())
  )
$$;

-- Every new client gets its coach-only companion row.
create function app.create_client_private() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.client_private (client_id) values (new.id) on conflict do nothing;
  return new;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------------------------
create trigger profiles_updated_at before update on public.profiles
  for each row execute function app.set_updated_at();
create trigger coaches_updated_at before update on public.coaches
  for each row execute function app.set_updated_at();
create trigger clients_updated_at before update on public.clients
  for each row execute function app.set_updated_at();
create trigger client_private_updated_at before update on public.client_private
  for each row execute function app.set_updated_at();

-- Ownership / identity columns cannot be changed by users (D-010).
create trigger profiles_immutable before update on public.profiles
  for each row execute function app.immutable_columns('id', 'role', 'email', 'consented_at', 'privacy_notice_version');
create trigger coaches_immutable before update on public.coaches
  for each row execute function app.immutable_columns('id');
create trigger clients_immutable before update on public.clients
  for each row execute function app.immutable_columns('id', 'coach_id', 'profile_id');
create trigger client_private_immutable before update on public.client_private
  for each row execute function app.immutable_columns('client_id');
create trigger invites_immutable before update on public.invites
  for each row execute function app.immutable_columns('id', 'coach_id', 'client_id', 'email', 'token_hash', 'expires_at', 'accepted_at');

create trigger clients_create_private after insert on public.clients
  for each row execute function app.create_client_private();

-- ---------------------------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.coaches enable row level security;
alter table public.clients enable row level security;
alter table public.client_private enable row level security;
alter table public.invites enable row level security;

-- profiles: yourself, your coach's... and, for a coach, their linked clients. No insert/delete policy:
-- profiles are created and removed by server code only.
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or app.is_coach_of_profile(id)
    or app.is_client_of_coach(id)
  );
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- coaches: a coach sees/edits their own row; a client sees their coach's brand fields.
create policy coaches_select on public.coaches for select to authenticated
  using (id = (select auth.uid()) or app.is_client_of_coach(id));
create policy coaches_update_own on public.coaches for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- clients: the coach manages; the client may read only their own row. A coach can only create
-- unlinked clients (profile_id is set by server code on invite acceptance) and can only hard-delete
-- clients who never accepted (accepted clients are archived instead, or self-delete via the server).
create policy clients_select on public.clients for select to authenticated
  using (coach_id = (select auth.uid()) or profile_id = (select auth.uid()));
create policy clients_insert on public.clients for insert to authenticated
  with check (coach_id = (select auth.uid()) and profile_id is null);
create policy clients_update on public.clients for update to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));
create policy clients_delete on public.clients for delete to authenticated
  using (coach_id = (select auth.uid()) and profile_id is null);

-- client_private: coach only.
create policy client_private_coach on public.client_private for all to authenticated
  using (app.coach_owns_client(client_id))
  with check (app.coach_owns_client(client_id));

-- invites: coach only. Token lookup and acceptance run server-side with the service role.
create policy invites_select on public.invites for select to authenticated
  using (coach_id = (select auth.uid()));
create policy invites_insert on public.invites for insert to authenticated
  with check (coach_id = (select auth.uid()) and app.coach_owns_client(client_id));
create policy invites_update on public.invites for update to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));
create policy invites_delete on public.invites for delete to authenticated
  using (coach_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- Privilege hardening (defence in depth on top of RLS)
-- ---------------------------------------------------------------------------------------------
-- The anonymous role never touches app tables; public pages use the server with the service role.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

-- Signed-in users get ordinary DML only. TRUNCATE ignores RLS, so it is not granted.
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;
