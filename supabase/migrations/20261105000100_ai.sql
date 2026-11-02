-- Phase 5: AI assistant storage, limits and weekly digests. See PLAN.md section 8 and DECISIONS.md D-089..
--
--  * AI is OFF until a coach switches it on, and the database refuses `ai_enabled` without a recorded
--    acknowledgement of the disclosure (data goes to Anthropic, which processes outside Australia).
--  * Everything the AI produces is coach-only (`ai_insights`). Clients only ever see a weekly digest the coach
--    has approved (`weekly_digests`), never a raw AI output.
--  * `ai_usage` is written by the server only: a coach can read their own usage but cannot edit it, so limits
--    and the cost log can't be quietly rewritten.

create type public.ai_insight_kind as enum ('checkin_brief', 'risk_reason', 'reply_draft', 'ask_answer');

-- ---------------------------------------------------------------------------------------------
-- Coach AI settings (coach-only; the former plan to keep these on `coaches` would have exposed them to clients)
-- ---------------------------------------------------------------------------------------------
create table public.coach_settings (
  coach_id uuid primary key references public.coaches (id) on delete cascade,
  ai_enabled boolean not null default false,
  ai_disclosed_at timestamptz,
  max_requests_per_hour int not null default 30 check (max_requests_per_hour between 1 and 500),
  max_requests_per_day int not null default 150 check (max_requests_per_day between 1 and 5000),
  monthly_token_budget int not null default 2000000 check (monthly_token_budget between 10000 and 100000000),
  digests_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not ai_enabled or ai_disclosed_at is not null)
);

-- ---------------------------------------------------------------------------------------------
-- AI outputs. Prompts are never stored; only the result, which model and prompt version made it, and what
-- it was based on. Cascades with the client, so deleting a client deletes what the AI said about them.
-- ---------------------------------------------------------------------------------------------
create table public.ai_insights (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  client_id uuid references public.clients (id) on delete cascade,
  kind public.ai_insight_kind not null,
  -- what this is about, e.g. 'check_in:<id>', 'risk:<client>:<date>', 'reply:<check-in>', 'ask:<id>'
  subject_key text not null check (char_length(subject_key) <= 120),
  -- sha256 of (feature, prompt version, model, minimised input): the cache key
  input_hash text not null check (input_hash ~ '^[0-9a-f]{64}$'),
  model text not null check (char_length(model) <= 80),
  prompt_version text not null check (char_length(prompt_version) <= 40),
  content jsonb not null check (jsonb_typeof(content) = 'object' and pg_column_size(content) < 60000),
  source_refs jsonb not null default '[]'::jsonb check (jsonb_typeof(source_refs) = 'array'),
  feedback smallint check (feedback in (-1, 1)),
  feedback_at timestamptz,
  created_at timestamptz not null default now(),
  unique (coach_id, kind, input_hash)
);
create index ai_insights_subject_idx on public.ai_insights (coach_id, kind, subject_key, created_at desc);
create index ai_insights_client_idx on public.ai_insights (client_id) where client_id is not null;

-- ---------------------------------------------------------------------------------------------
-- Usage and cost log: counts only. `client_id` is nulled (not deleted) with the client so the coach's bill still adds up.
-- ---------------------------------------------------------------------------------------------
create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  client_id uuid references public.clients (id) on delete set null,
  feature text not null check (feature in ('checkin_brief', 'risk_reason', 'reply_draft', 'weekly_digest', 'ask')),
  model text not null check (char_length(model) <= 80),
  input_tokens int not null default 0 check (input_tokens >= 0),
  output_tokens int not null default 0 check (output_tokens >= 0),
  cache_read_tokens int not null default 0 check (cache_read_tokens >= 0),
  -- an estimate from lib/ai/pricing.ts; null when the model isn't in the table
  cost_usd numeric(12, 6) check (cost_usd is null or cost_usd >= 0),
  outcome text not null check (outcome in ('ok', 'cache_hit', 'refused', 'invalid', 'error', 'limited')),
  latency_ms int check (latency_ms is null or latency_ms >= 0),
  created_at timestamptz not null default now()
);
create index ai_usage_coach_idx on public.ai_usage (coach_id, created_at desc);

-- ---------------------------------------------------------------------------------------------
-- Weekly digests: always a DRAFT first. The stats block is computed by code; the AI may only add words.
-- A client sees one only after the coach approves it.
-- ---------------------------------------------------------------------------------------------
create table public.weekly_digests (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1), -- always a Monday
  status text not null default 'draft' check (status in ('draft', 'approved', 'discarded')),
  ai_assisted boolean not null default false,
  headline text not null default '' check (char_length(headline) <= 200),
  wins jsonb not null default '[]'::jsonb check (jsonb_typeof(wins) = 'array' and jsonb_array_length(wins) <= 5),
  focus jsonb not null default '[]'::jsonb check (jsonb_typeof(focus) = 'array' and jsonb_array_length(focus) <= 5),
  stats jsonb not null default '{}'::jsonb check (jsonb_typeof(stats) = 'object' and pg_column_size(stats) < 20000),
  model text check (model is null or char_length(model) <= 80),
  prompt_version text check (prompt_version is null or char_length(prompt_version) <= 40),
  feedback smallint check (feedback in (-1, 1)),
  approved_at timestamptz,
  approved_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, week_start),
  check (status <> 'approved' or approved_at is not null)
);
create index weekly_digests_coach_idx on public.weekly_digests (coach_id, week_start desc);

-- ---------------------------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------------------------
-- A coach may only rate an insight; everything else about it is fixed once written.
create function app.ai_insights_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;
  if (to_jsonb(new) - 'feedback' - 'feedback_at') is distinct from (to_jsonb(old) - 'feedback' - 'feedback_at') then
    raise exception 'an AI output can only be rated, not edited' using errcode = '42501';
  end if;
  new.feedback_at := case when new.feedback is null then null else now() end;
  return new;
end
$$;

-- Stats and provenance are fixed by whoever generated the digest. A coach can edit the words while it is a draft,
-- approve it (stamped here, so it can't be forged) or discard it; an approved digest's words can't change under the client.
create function app.weekly_digests_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;
  if (new.id, new.coach_id, new.client_id, new.week_start, new.stats, new.ai_assisted, new.model, new.prompt_version, new.created_at, new.approved_at, new.approved_by)
     is distinct from
     (old.id, old.coach_id, old.client_id, old.week_start, old.stats, old.ai_assisted, old.model, old.prompt_version, old.created_at, old.approved_at, old.approved_by) then
    raise exception 'only the wording and status of a digest can be changed' using errcode = '42501';
  end if;
  if old.status = 'approved' and new.status = 'draft' then
    raise exception 'an approved digest cannot go back to a draft' using errcode = '42501';
  end if;
  if old.status = 'approved' and (new.headline, new.wins, new.focus) is distinct from (old.headline, old.wins, old.focus) then
    raise exception 'an approved digest cannot be edited; discard it instead' using errcode = '42501';
  end if;
  if new.status = 'approved' and old.status <> 'approved' then
    new.approved_at := now();
    new.approved_by := (select auth.uid());
  end if;
  return new;
end
$$;

create trigger coach_settings_updated_at before update on public.coach_settings for each row execute function app.set_updated_at();
create trigger coach_settings_immutable before update on public.coach_settings for each row execute function app.immutable_columns('coach_id');
create trigger ai_insights_guard_trg before update on public.ai_insights for each row execute function app.ai_insights_guard();
create trigger weekly_digests_updated_at before update on public.weekly_digests for each row execute function app.set_updated_at();
create trigger weekly_digests_guard_trg before update on public.weekly_digests for each row execute function app.weekly_digests_guard();

-- ---------------------------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------------------------
alter table public.coach_settings enable row level security;
alter table public.ai_insights enable row level security;
alter table public.ai_usage enable row level security;
alter table public.weekly_digests enable row level security;

create policy coach_settings_select on public.coach_settings for select to authenticated using (coach_id = (select auth.uid()));
create policy coach_settings_insert on public.coach_settings for insert to authenticated with check (coach_id = (select auth.uid()) and app.is_coach());
create policy coach_settings_update on public.coach_settings for update to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));

create policy ai_insights_select on public.ai_insights for select to authenticated
  using (coach_id = (select auth.uid()) and (client_id is null or app.coach_owns_client(client_id)));
create policy ai_insights_insert on public.ai_insights for insert to authenticated
  with check (coach_id = (select auth.uid()) and (client_id is null or app.coach_owns_client(client_id)));
create policy ai_insights_update on public.ai_insights for update to authenticated
  using (coach_id = (select auth.uid()) and (client_id is null or app.coach_owns_client(client_id)))
  with check (coach_id = (select auth.uid()) and (client_id is null or app.coach_owns_client(client_id)));
create policy ai_insights_delete on public.ai_insights for delete to authenticated
  using (coach_id = (select auth.uid()) and (client_id is null or app.coach_owns_client(client_id)));

-- Read-only to the coach; the server writes it.
create policy ai_usage_select on public.ai_usage for select to authenticated using (coach_id = (select auth.uid()));

create policy weekly_digests_select_coach on public.weekly_digests for select to authenticated using (app.coach_owns_client(client_id));
create policy weekly_digests_select_client on public.weekly_digests for select to authenticated using (status = 'approved' and app.is_client_self(client_id));
create policy weekly_digests_insert on public.weekly_digests for insert to authenticated
  with check (app.coach_owns_client(client_id) and coach_id = (select auth.uid()) and status = 'draft');
create policy weekly_digests_update on public.weekly_digests for update to authenticated
  using (app.coach_owns_client(client_id)) with check (app.coach_owns_client(client_id));
create policy weekly_digests_delete on public.weekly_digests for delete to authenticated
  using (app.coach_owns_client(client_id) and status <> 'approved');

-- ---------------------------------------------------------------------------------------------
-- RPC: what a coach has used. SECURITY INVOKER, so a coach asking about anyone else's id just sees zeros.
-- Only requests that reached (or tried to reach) the model count towards the hourly and daily limits.
-- ---------------------------------------------------------------------------------------------
create function public.ai_usage_summary(p_coach_id uuid, p_month_start timestamptz) returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'requests_last_hour', count(*) filter (where outcome in ('ok', 'refused', 'invalid', 'error') and created_at >= now() - interval '1 hour'),
    'requests_last_day', count(*) filter (where outcome in ('ok', 'refused', 'invalid', 'error') and created_at >= now() - interval '1 day'),
    'requests_this_month', count(*) filter (where outcome in ('ok', 'refused', 'invalid', 'error')),
    'tokens_this_month', coalesce(sum(input_tokens + output_tokens), 0),
    'cost_usd_this_month', coalesce(sum(cost_usd), 0)
  )
  from public.ai_usage
  where coach_id = p_coach_id and created_at >= p_month_start
$$;

revoke execute on function public.ai_usage_summary(uuid, timestamptz) from public, anon;
grant execute on function public.ai_usage_summary(uuid, timestamptz) to authenticated, service_role;
