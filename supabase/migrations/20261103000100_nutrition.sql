-- Phase 3a: nutrition. Foods, recipes, meal plans, targets, the food diary.
-- See PLAN.md sections 4, 5 and 9, and DECISIONS.md D-013, D-014, D-065..D-068.
--
-- Foods are referenced by (provider, provider_food_id) and every diary/recipe/plan item carries a
-- SNAPSHOT of its nutrients (D-014), so changing a food or swapping the (TBC) food database never
-- rewrites history. Built-in placeholder foods live in code, not here (D-013).

create type public.serving_unit as enum ('g', 'mL', 'piece');
create type public.meal_type as enum ('breakfast', 'lunch', 'dinner', 'snacks');
create type public.day_type as enum ('training', 'rest');

-- ---------------------------------------------------------------------------------------------
-- Foods created by a coach or by one of their clients. Nutrients are per serving.
-- ---------------------------------------------------------------------------------------------
create table public.foods (
  id uuid primary key default gen_random_uuid(),
  owner_coach_id uuid not null references public.coaches (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  brand text check (char_length(brand) <= 80),
  barcode text check (barcode ~ '^[0-9]{6,14}$'),
  serving_size numeric(8, 2) not null default 100 check (serving_size > 0 and serving_size <= 10000),
  serving_unit public.serving_unit not null default 'g',
  kcal numeric(7, 1) not null check (kcal between 0 and 20000),
  protein_g numeric(6, 1) not null default 0 check (protein_g between 0 and 2000),
  carbs_g numeric(6, 1) not null default 0 check (carbs_g between 0 and 2000),
  fat_g numeric(6, 1) not null default 0 check (fat_g between 0 and 2000),
  fibre_g numeric(6, 1) check (fibre_g between 0 and 2000),
  sugar_g numeric(6, 1) check (sugar_g between 0 and 2000),
  sodium_mg numeric(8, 1) check (sodium_mg between 0 and 200000),
  source text not null default 'custom' check (source in ('custom', 'coach', 'client')),
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index foods_owner_name_idx on public.foods (owner_coach_id, lower(name));
create index foods_barcode_idx on public.foods (owner_coach_id, barcode) where barcode is not null;

-- Recipes (coach-only). Ingredients are a validated jsonb array of snapshot items.
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  servings numeric(5, 1) not null default 1 check (servings > 0 and servings <= 100),
  notes text not null default '' check (char_length(notes) <= 2000),
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 60 and pg_column_size(items) < 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recipes_coach_idx on public.recipes (coach_id);

-- Meal plans: a template or a client's own copy (like programs). Each day holds its meals as jsonb (D-065).
create table public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  client_id uuid references public.clients (id) on delete cascade,
  is_template boolean not null default true,
  name text not null check (char_length(name) between 1 and 80),
  notes text not null default '' check (char_length(notes) <= 2000),
  status public.program_status not null default 'active',
  source_plan_id uuid references public.meal_plans (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((is_template and client_id is null) or (not is_template and client_id is not null))
);
create unique index meal_plans_one_active_per_client on public.meal_plans (client_id) where client_id is not null and status = 'active';
create index meal_plans_coach_idx on public.meal_plans (coach_id);

create table public.meal_plan_days (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.meal_plans (id) on delete cascade,
  position int not null check (position >= 0),
  name text not null check (char_length(name) between 1 and 60),
  day_type public.day_type,
  meals jsonb not null default '[]'::jsonb check (jsonb_typeof(meals) = 'array' and jsonb_array_length(meals) <= 12 and pg_column_size(meals) < 200000),
  constraint meal_plan_days_position_key unique (plan_id, position) deferrable initially deferred
);

-- Targets per client and day type. New rows are added over time (effective_from) so history is kept.
create table public.nutrition_targets (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  day_type public.day_type not null,
  kcal numeric(7, 1) not null check (kcal between 500 and 20000),
  protein_g numeric(6, 1) not null check (protein_g between 0 and 1000),
  carbs_g numeric(6, 1) not null check (carbs_g between 0 and 2000),
  fat_g numeric(6, 1) not null check (fat_g between 0 and 1000),
  fibre_g numeric(6, 1) check (fibre_g between 0 and 300),
  water_ml int check (water_ml between 0 and 20000),
  effective_from date not null,
  created_at timestamptz not null default now(),
  unique (client_id, day_type, effective_from)
);
create index nutrition_targets_client_idx on public.nutrition_targets (client_id, day_type, effective_from desc);

-- One row per client per day for things that aren't food entries: water and a manual day-type override.
create table public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  log_date date not null,
  day_type_override public.day_type,
  water_ml int not null default 0 check (water_ml between 0 and 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, log_date)
);

-- The food diary. Nutrient columns are the SNAPSHOT for the logged quantity.
create table public.food_log_entries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  log_date date not null,
  meal public.meal_type not null,
  food_id uuid references public.foods (id) on delete set null,
  provider text check (provider in ('custom', 'placeholder', 'external')),
  provider_food_id text check (char_length(provider_food_id) <= 80),
  name text not null check (char_length(name) between 1 and 120),
  brand text check (char_length(brand) <= 80),
  quantity numeric(8, 2) not null check (quantity > 0 and quantity <= 100000),
  unit public.serving_unit not null default 'g',
  kcal numeric(7, 1) not null check (kcal between 0 and 20000),
  protein_g numeric(6, 1) not null default 0 check (protein_g between 0 and 2000),
  carbs_g numeric(6, 1) not null default 0 check (carbs_g between 0 and 2000),
  fat_g numeric(6, 1) not null default 0 check (fat_g between 0 and 2000),
  fibre_g numeric(6, 1) check (fibre_g between 0 and 2000),
  sugar_g numeric(6, 1) check (sugar_g between 0 and 2000),
  sodium_mg numeric(8, 1) check (sodium_mg between 0 and 200000),
  is_quick_add boolean not null default false,
  -- coach review (clients cannot touch these; see food_log_entries_guard)
  flagged boolean not null default false,
  flag_reason text check (char_length(flag_reason) <= 300),
  coach_edited boolean not null default false,
  edited_by uuid references public.profiles (id) on delete set null,
  original_values jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index food_log_entries_day_idx on public.food_log_entries (client_id, log_date);

create table public.favourite_foods (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  food_id uuid references public.foods (id) on delete set null,
  provider text not null check (provider in ('custom', 'placeholder', 'external')),
  provider_food_id text not null check (char_length(provider_food_id) <= 80),
  name text not null check (char_length(name) between 1 and 120),
  brand text check (char_length(brand) <= 80),
  quantity numeric(8, 2) not null check (quantity > 0 and quantity <= 100000),
  unit public.serving_unit not null default 'g',
  created_at timestamptz not null default now(),
  unique (client_id, provider, provider_food_id)
);

create table public.saved_meals (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 60 and pg_column_size(items) < 100000),
  created_at timestamptz not null default now()
);
create index saved_meals_client_idx on public.saved_meals (client_id);

-- ---------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------
create function app.coach_owns_meal_plan(pid uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.meal_plans p where p.id = pid and p.coach_id = (select auth.uid()))
$$;

create function app.can_read_meal_plan(pid uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.meal_plans p
    where p.id = pid and (p.coach_id = (select auth.uid()) or app.is_client_self(p.client_id))
  )
$$;

-- Clients may create foods (unverified) but only the coach can verify; verified foods are then shared.
create function app.foods_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;
  if app.my_role() = 'client' then
    if new.verified then
      raise exception 'only your coach can verify a food' using errcode = '42501';
    end if;
    if tg_op = 'INSERT' then
      new.source := 'client';
    end if;
  elsif tg_op = 'INSERT' then
    new.source := 'coach';
  end if;
  return new;
end
$$;

-- Diary guard: clients log and edit their own entries but can't touch review fields; when a coach
-- corrects an entry, the original values are preserved once and the entry is marked as coach-edited.
create function app.food_log_entries_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;
  if app.my_role() = 'coach' then
    if new.log_date is distinct from old.log_date then
      raise exception 'column "log_date" cannot be modified' using errcode = '42501';
    end if;
    if (new.name, new.quantity, new.unit, new.meal, new.kcal, new.protein_g, new.carbs_g, new.fat_g, new.fibre_g, new.sugar_g, new.sodium_mg)
       is distinct from
       (old.name, old.quantity, old.unit, old.meal, old.kcal, old.protein_g, old.carbs_g, old.fat_g, old.fibre_g, old.sugar_g, old.sodium_mg) then
      new.coach_edited := true;
      new.edited_by := (select auth.uid());
      new.original_values := coalesce(old.original_values, jsonb_build_object(
        'name', old.name, 'quantity', old.quantity, 'unit', old.unit, 'meal', old.meal, 'kcal', old.kcal,
        'protein_g', old.protein_g, 'carbs_g', old.carbs_g, 'fat_g', old.fat_g
      ));
    end if;
  else
    if (new.flagged, new.flag_reason, new.coach_edited, new.edited_by, new.original_values)
       is distinct from
       (old.flagged, old.flag_reason, old.coach_edited, old.edited_by, old.original_values) then
      raise exception 'review fields can only be changed by your coach' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------------------------
create trigger foods_updated_at before update on public.foods for each row execute function app.set_updated_at();
create trigger recipes_updated_at before update on public.recipes for each row execute function app.set_updated_at();
create trigger meal_plans_updated_at before update on public.meal_plans for each row execute function app.set_updated_at();
create trigger daily_logs_updated_at before update on public.daily_logs for each row execute function app.set_updated_at();
create trigger food_log_entries_updated_at before update on public.food_log_entries for each row execute function app.set_updated_at();

create trigger foods_guard_trg before insert or update on public.foods for each row execute function app.foods_guard();
create trigger food_log_entries_guard_trg before update on public.food_log_entries for each row execute function app.food_log_entries_guard();

create trigger foods_immutable before update on public.foods for each row execute function app.immutable_columns('id', 'owner_coach_id', 'created_by', 'source');
create trigger recipes_immutable before update on public.recipes for each row execute function app.immutable_columns('id', 'coach_id');
create trigger meal_plans_immutable before update on public.meal_plans
  for each row execute function app.immutable_columns('id', 'coach_id', 'client_id', 'is_template', 'source_plan_id');
create trigger meal_plan_days_immutable before update on public.meal_plan_days for each row execute function app.immutable_columns('id', 'plan_id');
create trigger nutrition_targets_immutable before update on public.nutrition_targets for each row execute function app.immutable_columns('id', 'client_id');
create trigger daily_logs_immutable before update on public.daily_logs for each row execute function app.immutable_columns('id', 'client_id', 'log_date');
create trigger food_log_entries_immutable before update on public.food_log_entries for each row execute function app.immutable_columns('id', 'client_id', 'log_date');
create trigger favourite_foods_immutable before update on public.favourite_foods for each row execute function app.immutable_columns('id', 'client_id');
create trigger saved_meals_immutable before update on public.saved_meals for each row execute function app.immutable_columns('id', 'client_id');

-- ---------------------------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------------------------
alter table public.foods enable row level security;
alter table public.recipes enable row level security;
alter table public.meal_plans enable row level security;
alter table public.meal_plan_days enable row level security;
alter table public.nutrition_targets enable row level security;
alter table public.daily_logs enable row level security;
alter table public.food_log_entries enable row level security;
alter table public.favourite_foods enable row level security;
alter table public.saved_meals enable row level security;

-- foods: the coach sees everything in their network; a client sees foods their coach made, verified ones,
-- and their own. Clients can add (unverified) foods to their coach's network and manage their own until verified.
create policy foods_select on public.foods for select to authenticated
  using (
    owner_coach_id = (select auth.uid())
    or (app.is_client_of_coach(owner_coach_id) and (verified or created_by = (select auth.uid()) or created_by = owner_coach_id))
  );
create policy foods_insert on public.foods for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (owner_coach_id = (select auth.uid()) or (app.is_client_of_coach(owner_coach_id) and not verified))
  );
create policy foods_update on public.foods for update to authenticated
  using (owner_coach_id = (select auth.uid()) or (created_by = (select auth.uid()) and app.is_client_of_coach(owner_coach_id) and not verified))
  with check (owner_coach_id = (select auth.uid()) or (created_by = (select auth.uid()) and app.is_client_of_coach(owner_coach_id) and not verified));
create policy foods_delete on public.foods for delete to authenticated
  using (owner_coach_id = (select auth.uid()) or (created_by = (select auth.uid()) and not verified));

-- recipes: coach only
create policy recipes_all on public.recipes for all to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));

-- meal plans (same shape as programs)
create policy meal_plans_select on public.meal_plans for select to authenticated
  using (coach_id = (select auth.uid()) or app.is_client_self(client_id));
create policy meal_plans_insert on public.meal_plans for insert to authenticated
  with check (coach_id = (select auth.uid()) and (client_id is null or app.coach_owns_client(client_id)));
create policy meal_plans_update on public.meal_plans for update to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()) and (client_id is null or app.coach_owns_client(client_id)));
create policy meal_plans_delete on public.meal_plans for delete to authenticated
  using (coach_id = (select auth.uid()));

create policy meal_plan_days_select on public.meal_plan_days for select to authenticated using (app.can_read_meal_plan(plan_id));
create policy meal_plan_days_write on public.meal_plan_days for all to authenticated
  using (app.coach_owns_meal_plan(plan_id)) with check (app.coach_owns_meal_plan(plan_id));

-- targets: the coach sets them, the client reads them
create policy nutrition_targets_select on public.nutrition_targets for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy nutrition_targets_write on public.nutrition_targets for all to authenticated
  using (app.coach_owns_client(client_id)) with check (app.coach_owns_client(client_id));

-- client-owned, coach-readable
create policy daily_logs_select on public.daily_logs for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy daily_logs_write on public.daily_logs for all to authenticated
  using (app.is_client_self(client_id)) with check (app.is_client_self(client_id));

-- diary: the coach can read and correct/flag (see the guard) but not add or delete entries
create policy food_log_entries_select on public.food_log_entries for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy food_log_entries_insert on public.food_log_entries for insert to authenticated
  with check (app.is_client_self(client_id) and not flagged and not coach_edited and edited_by is null and original_values is null);
create policy food_log_entries_update on public.food_log_entries for update to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id))
  with check (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy food_log_entries_delete on public.food_log_entries for delete to authenticated
  using (app.is_client_self(client_id));

create policy favourite_foods_select on public.favourite_foods for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy favourite_foods_write on public.favourite_foods for all to authenticated
  using (app.is_client_self(client_id)) with check (app.is_client_self(client_id));

create policy saved_meals_select on public.saved_meals for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy saved_meals_write on public.saved_meals for all to authenticated
  using (app.is_client_self(client_id)) with check (app.is_client_self(client_id));

-- ---------------------------------------------------------------------------------------------
-- RPC: clone a meal plan (assign a template to a client, or duplicate). SECURITY INVOKER.
-- ---------------------------------------------------------------------------------------------
create function public.clone_meal_plan(p_source uuid, p_name text, p_target_client uuid default null) returns uuid
language plpgsql
set search_path = ''
as $$
declare
  src public.meal_plans;
  new_id uuid := gen_random_uuid();
begin
  select * into src from public.meal_plans where id = p_source and coach_id = (select auth.uid());
  if not found then
    raise exception 'meal plan not found' using errcode = '42501';
  end if;

  if p_target_client is not null then
    if not app.coach_owns_client(p_target_client) then
      raise exception 'client not found' using errcode = '42501';
    end if;
    update public.meal_plans set status = 'completed' where client_id = p_target_client and status = 'active';
  end if;

  insert into public.meal_plans (id, coach_id, client_id, is_template, name, notes, status, source_plan_id)
  values (new_id, src.coach_id, p_target_client, p_target_client is null, coalesce(nullif(trim(p_name), ''), src.name), src.notes, 'active', src.id);

  insert into public.meal_plan_days (plan_id, position, name, day_type, meals)
  select new_id, d.position, d.name, d.day_type, d.meals from public.meal_plan_days d where d.plan_id = src.id;

  return new_id;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- RPC: save a whole meal plan atomically (upsert days by id, delete the rest). SECURITY INVOKER.
-- ---------------------------------------------------------------------------------------------
create function public.save_meal_plan(p jsonb) returns void
language plpgsql
set search_path = ''
as $$
declare
  pid uuid := (p ->> 'id')::uuid;
begin
  if jsonb_typeof(p -> 'days') is distinct from 'array' or jsonb_array_length(p -> 'days') > 14 then
    raise exception 'a meal plan has at most 14 days' using errcode = '22023';
  end if;

  update public.meal_plans
  set name = p ->> 'name', notes = coalesce(p ->> 'notes', '')
  where id = pid and coach_id = (select auth.uid());
  if not found then
    raise exception 'meal plan not found' using errcode = '42501';
  end if;

  delete from public.meal_plan_days where plan_id = pid and id not in (
    select (d ->> 'id')::uuid from jsonb_array_elements(p -> 'days') d
  );

  insert into public.meal_plan_days (id, plan_id, position, name, day_type, meals)
  select (d ->> 'id')::uuid, pid, (ord - 1)::int, d ->> 'name', nullif(d ->> 'day_type', '')::public.day_type, coalesce(d -> 'meals', '[]'::jsonb)
  from jsonb_array_elements(p -> 'days') with ordinality as t(d, ord)
  on conflict (id) do update set position = excluded.position, name = excluded.name, day_type = excluded.day_type, meals = excluded.meals
  where public.meal_plan_days.plan_id = pid;
end
$$;

revoke execute on function public.clone_meal_plan(uuid, text, uuid) from public, anon;
revoke execute on function public.save_meal_plan(jsonb) from public, anon;
grant execute on function public.clone_meal_plan(uuid, text, uuid) to authenticated, service_role;
grant execute on function public.save_meal_plan(jsonb) to authenticated, service_role;
