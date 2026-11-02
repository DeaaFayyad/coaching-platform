-- Phase 4: check-ins, safety flags, messaging, notifications, risk scores, job log.
-- See PLAN.md sections 4, 5, 7 (Phase 4), 10 and DECISIONS.md D-073..D-080.
--
-- Pattern recap
--  * Forms are coach-owned; each check-in carries a SNAPSHOT of its form, so editing a form later never
--    changes past check-ins (D-023). Questions/answers per the snapshot; answers are typed rows.
--  * A client may only SUBMIT their own pending check-in (via submit_check_in); a coach may only REVIEW.
--    Column-level limits are enforced by triggers (D-010).
--  * Server-written tables (notifications, job_runs, attention_flags) have no end-user INSERT policy.

create type public.check_in_state as enum ('pending', 'submitted', 'missed');
create type public.review_status as enum ('new', 'reviewed', 'needs_follow_up');
create type public.attention_category as enum ('injury', 'disordered_eating', 'self_harm', 'other');
create type public.risk_level as enum ('low', 'medium', 'high', 'critical');

-- ---------------------------------------------------------------------------------------------
-- Check-in forms and schedules
-- ---------------------------------------------------------------------------------------------
create table public.check_in_forms (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  -- ordered array of { id, type, label, required, help, config }, validated by the app (Zod) and size-limited here
  questions jsonb not null default '[]'::jsonb check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) <= 30 and pg_column_size(questions) < 100000),
  is_default boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index check_in_forms_one_default on public.check_in_forms (coach_id) where is_default and archived_at is null;
create index check_in_forms_coach_idx on public.check_in_forms (coach_id);

-- One weekly schedule per client (MVP). The daily job turns it into check-in rows.
create table public.check_in_schedules (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique references public.clients (id) on delete cascade,
  form_id uuid references public.check_in_forms (id) on delete set null,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Monday
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.check_ins (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  coach_id uuid not null references public.coaches (id) on delete cascade,
  form_id uuid references public.check_in_forms (id) on delete set null,
  schedule_id uuid references public.check_in_schedules (id) on delete set null,
  due_on date not null,
  state public.check_in_state not null default 'pending',
  review_status public.review_status,
  form_snapshot jsonb not null check (jsonb_typeof(form_snapshot) = 'object' and pg_column_size(form_snapshot) < 100000),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  coach_notes text not null default '' check (char_length(coach_notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, due_on),
  unique (id, client_id),
  check (
    (state = 'submitted' and submitted_at is not null and review_status is not null)
    or (state <> 'submitted' and review_status is null)
  )
);
create index check_ins_coach_inbox_idx on public.check_ins (coach_id, state, submitted_at desc);
create index check_ins_client_idx on public.check_ins (client_id, due_on desc);

create table public.check_in_answers (
  id uuid primary key default gen_random_uuid(),
  check_in_id uuid not null,
  client_id uuid not null,
  question_id text not null check (char_length(question_id) <= 64),
  question_label text not null check (char_length(question_label) <= 200),
  question_type text not null check (question_type in ('scale', 'number', 'text', 'yes_no', 'photo')),
  value_number numeric(10, 2),
  value_text text check (char_length(value_text) <= 2000),
  value_bool boolean,
  photo_id uuid references public.progress_photos (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (check_in_id, client_id) references public.check_ins (id, client_id) on delete cascade,
  unique (check_in_id, question_id),
  check (num_nonnulls(value_number, value_text, value_bool, photo_id) = 1)
);
create index check_in_answers_client_idx on public.check_in_answers (client_id, question_id);

-- ---------------------------------------------------------------------------------------------
-- Safety: things a coach needs to look at as a person (injury, disordered eating, self-harm). Raised by
-- server code (deterministic screen, never dependent on AI); the client cannot see or write them.
-- ---------------------------------------------------------------------------------------------
create table public.attention_flags (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  source_type text not null check (source_type in ('check_in', 'message')),
  source_id uuid not null,
  category public.attention_category not null,
  detected_by text not null default 'rules' check (detected_by in ('rules', 'llm')),
  matched text check (char_length(matched) <= 80),
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (source_type, source_id, category)
);
create index attention_flags_coach_idx on public.attention_flags (coach_id, status, created_at desc);

-- ---------------------------------------------------------------------------------------------
-- Messaging: one thread per coach/client pair
-- ---------------------------------------------------------------------------------------------
create table public.threads (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  client_id uuid not null unique references public.clients (id) on delete cascade,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, client_id)
);
create index threads_coach_idx on public.threads (coach_id, last_message_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null,
  client_id uuid not null,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  sender_role public.user_role not null,
  body text not null default '' check (char_length(body) <= 4000),
  attachment_path text check (attachment_path is null or attachment_path like client_id::text || '/%'),
  -- how an AI draft was used, if at all (D-024); only fully human-written messages feed the coach's style sample
  draft_source text check (draft_source in ('ai_edited', 'ai_unedited')),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (thread_id, client_id) references public.threads (id, client_id) on delete cascade,
  check (body <> '' or attachment_path is not null)
);
create index messages_thread_idx on public.messages (thread_id, created_at);
create index messages_unread_idx on public.messages (thread_id) where read_at is null;

-- ---------------------------------------------------------------------------------------------
-- Notifications (in-app). Created by server code for the recipient; the recipient reads and marks read.
-- No health data in titles or bodies: they are also what emails are built from (D-025).
-- ---------------------------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (char_length(type) <= 40),
  title text not null check (char_length(title) <= 120),
  body text not null default '' check (char_length(body) <= 300),
  link text check (link is null or link ~ '^/(coach|client)(/|$)'),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  read_at timestamptz,
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);
create index notifications_unread_idx on public.notifications (recipient_id) where read_at is null;

-- ---------------------------------------------------------------------------------------------
-- Risk scores (rule-based; the LLM only ever adds the explanation, Phase 5) and the job log
-- ---------------------------------------------------------------------------------------------
create table public.risk_scores (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  coach_id uuid not null references public.coaches (id) on delete cascade,
  scored_on date not null,
  score int not null check (score between 0 and 100),
  level public.risk_level not null,
  signals jsonb not null default '[]'::jsonb check (jsonb_typeof(signals) = 'array'),
  reason text not null default '' check (char_length(reason) <= 400),
  config_version text not null,
  created_at timestamptz not null default now(),
  unique (client_id, scored_on)
);
create index risk_scores_coach_idx on public.risk_scores (coach_id, scored_on desc, score desc);

-- Operational log written by the daily job: counts only, never client content.
create table public.job_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null check (char_length(job) <= 40),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'ok', 'partial', 'failed')),
  stats jsonb not null default '{}'::jsonb
);

-- ---------------------------------------------------------------------------------------------
-- Helpers (SECURITY DEFINER, reviewed; see tests/rls/meta.test.ts)
-- ---------------------------------------------------------------------------------------------
create function app.check_in_is_pending(cid uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.check_ins c
    where c.id = cid and c.state = 'pending' and app.is_client_self(c.client_id)
  )
$$;

-- Keeps threads.last_message_at current. Definer because participants have no UPDATE policy on threads.
create function app.touch_thread() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.threads set last_message_at = new.created_at where id = new.thread_id;
  return new;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------------------------
-- A client may only submit (pending -> submitted, review_status = 'new'); a coach may only review.
create function app.check_ins_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;

  if app.my_role() = 'client' then
    if (new.id, new.client_id, new.coach_id, new.form_id, new.schedule_id, new.due_on, new.form_snapshot, new.coach_notes, new.reviewed_at, new.reviewed_by)
       is distinct from
       (old.id, old.client_id, old.coach_id, old.form_id, old.schedule_id, old.due_on, old.form_snapshot, old.coach_notes, old.reviewed_at, old.reviewed_by) then
      raise exception 'a client can only submit their check-in' using errcode = '42501';
    end if;
    if old.state <> 'pending' or new.state <> 'submitted' or new.review_status is distinct from 'new' then
      raise exception 'a client can only submit a pending check-in' using errcode = '42501';
    end if;
  else
    if (new.id, new.client_id, new.coach_id, new.form_id, new.schedule_id, new.due_on, new.form_snapshot, new.state, new.submitted_at)
       is distinct from
       (old.id, old.client_id, old.coach_id, old.form_id, old.schedule_id, old.due_on, old.form_snapshot, old.state, old.submitted_at) then
      raise exception 'a coach can only review a check-in' using errcode = '42501';
    end if;
    if new.review_status is distinct from old.review_status then
      if new.review_status = 'new' then
        new.reviewed_at := null;
        new.reviewed_by := null;
      else
        new.reviewed_at := now();
        new.reviewed_by := (select auth.uid());
      end if;
    end if;
  end if;
  return new;
end
$$;

-- Messages are immutable except read_at, which only the recipient may set, once.
create function app.messages_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;
  if (to_jsonb(new) - 'read_at') is distinct from (to_jsonb(old) - 'read_at') then
    raise exception 'messages cannot be edited' using errcode = '42501';
  end if;
  if new.read_at is distinct from old.read_at and (old.read_at is not null or new.read_at is null or old.sender_id = (select auth.uid())) then
    raise exception 'only the recipient can mark a message read' using errcode = '42501';
  end if;
  return new;
end
$$;

create function app.notifications_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;
  if (to_jsonb(new) - 'read_at') is distinct from (to_jsonb(old) - 'read_at') then
    raise exception 'notifications can only be marked read' using errcode = '42501';
  end if;
  return new;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------------------------
create trigger check_in_forms_updated_at before update on public.check_in_forms for each row execute function app.set_updated_at();
create trigger check_in_schedules_updated_at before update on public.check_in_schedules for each row execute function app.set_updated_at();
create trigger check_ins_updated_at before update on public.check_ins for each row execute function app.set_updated_at();

create trigger check_in_forms_immutable before update on public.check_in_forms for each row execute function app.immutable_columns('id', 'coach_id');
create trigger check_in_schedules_immutable before update on public.check_in_schedules for each row execute function app.immutable_columns('id', 'client_id');
create trigger attention_flags_immutable before update on public.attention_flags
  for each row execute function app.immutable_columns('id', 'coach_id', 'client_id', 'source_type', 'source_id', 'category', 'detected_by');
create trigger check_ins_guard_trg before update on public.check_ins for each row execute function app.check_ins_guard();
create trigger messages_guard_trg before update on public.messages for each row execute function app.messages_guard();
create trigger notifications_guard_trg before update on public.notifications for each row execute function app.notifications_guard();
create trigger risk_scores_immutable before update on public.risk_scores for each row execute function app.immutable_columns('id', 'coach_id', 'client_id', 'scored_on');
create trigger messages_touch_thread after insert on public.messages for each row execute function app.touch_thread();

-- ---------------------------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------------------------
alter table public.check_in_forms enable row level security;
alter table public.check_in_schedules enable row level security;
alter table public.check_ins enable row level security;
alter table public.check_in_answers enable row level security;
alter table public.attention_flags enable row level security;
alter table public.threads enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.risk_scores enable row level security;
alter table public.job_runs enable row level security; -- no policies: server only

create policy check_in_forms_all on public.check_in_forms for all to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));

create policy check_in_schedules_select on public.check_in_schedules for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
-- The form subquery runs under the caller's RLS, so it only matches forms the coach owns.
create policy check_in_schedules_write on public.check_in_schedules for all to authenticated
  using (app.coach_owns_client(client_id))
  with check (app.coach_owns_client(client_id) and (form_id is null or exists (select 1 from public.check_in_forms f where f.id = form_id)));

create policy check_ins_select on public.check_ins for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy check_ins_insert on public.check_ins for insert to authenticated
  with check (coach_id = (select auth.uid()) and app.coach_owns_client(client_id));
create policy check_ins_update on public.check_ins for update to authenticated
  using (app.coach_owns_client(client_id) or (app.is_client_self(client_id) and state = 'pending'))
  with check (app.coach_owns_client(client_id) or app.is_client_self(client_id));
create policy check_ins_delete on public.check_ins for delete to authenticated
  using (app.coach_owns_client(client_id) and state = 'pending');

create policy check_in_answers_select on public.check_in_answers for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy check_in_answers_insert on public.check_in_answers for insert to authenticated
  with check (app.is_client_self(client_id) and app.check_in_is_pending(check_in_id));
create policy check_in_answers_delete on public.check_in_answers for delete to authenticated
  using (app.is_client_self(client_id) and app.check_in_is_pending(check_in_id));

create policy attention_flags_all on public.attention_flags for all to authenticated
  using (app.coach_owns_client(client_id)) with check (app.coach_owns_client(client_id) and coach_id = (select auth.uid()));

create policy threads_select on public.threads for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy threads_insert on public.threads for insert to authenticated
  with check (
    (app.coach_owns_client(client_id) and coach_id = (select auth.uid()))
    or (app.is_client_self(client_id) and app.is_client_of_coach(coach_id))
  );

create policy messages_select on public.messages for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy messages_insert on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and ((sender_role = 'client' and app.is_client_self(client_id)) or (sender_role = 'coach' and app.coach_owns_client(client_id)))
    and (draft_source is null or sender_role = 'coach')
    and read_at is null
  );
create policy messages_update on public.messages for update to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id))
  with check (app.is_client_self(client_id) or app.coach_owns_client(client_id));

create policy notifications_select on public.notifications for select to authenticated using (recipient_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated using (recipient_id = (select auth.uid()));

create policy risk_scores_all on public.risk_scores for all to authenticated
  using (app.coach_owns_client(client_id)) with check (app.coach_owns_client(client_id) and coach_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- RPC: submit a check-in atomically: answers, linked metrics (e.g. weight -> body_metrics) and the state change
-- in one transaction. SECURITY INVOKER: only the client's own pending check-in can be submitted.
-- ---------------------------------------------------------------------------------------------
create function public.submit_check_in(p_check_in_id uuid, p_answers jsonb, p_on date) returns void
language plpgsql
set search_path = ''
as $$
declare
  ci public.check_ins;
  a jsonb;
  q jsonb;
  metric text;
  num numeric;
begin
  if jsonb_typeof(p_answers) is distinct from 'array' or jsonb_array_length(p_answers) > 40 then
    raise exception 'invalid answers' using errcode = '22023';
  end if;
  if p_on < current_date - 30 or p_on > current_date + 1 then
    raise exception 'invalid date' using errcode = '22023';
  end if;

  select * into ci from public.check_ins where id = p_check_in_id and state = 'pending' and app.is_client_self(client_id) for update;
  if not found then
    raise exception 'check-in not found' using errcode = '42501';
  end if;

  delete from public.check_in_answers where check_in_id = ci.id;

  for a in select value from jsonb_array_elements(p_answers) loop
    select x into q from jsonb_array_elements(ci.form_snapshot -> 'questions') x where x ->> 'id' = a ->> 'question_id' limit 1;
    if q is null then
      raise exception 'unknown question' using errcode = '22023';
    end if;
    if a ->> 'photo_id' is not null and not exists (
      select 1 from public.progress_photos ph where ph.id = (a ->> 'photo_id')::uuid and ph.client_id = ci.client_id
    ) then
      raise exception 'unknown photo' using errcode = '22023';
    end if;

    insert into public.check_in_answers (check_in_id, client_id, question_id, question_label, question_type, value_number, value_text, value_bool, photo_id)
    values (
      ci.id, ci.client_id, q ->> 'id', left(q ->> 'label', 200), q ->> 'type',
      nullif(a ->> 'value_number', '')::numeric, nullif(a ->> 'value_text', ''), nullif(a ->> 'value_bool', '')::boolean, nullif(a ->> 'photo_id', '')::uuid
    );

    -- A question can be linked to a body metric (e.g. weight): record it in the client's progress too.
    metric := q -> 'config' ->> 'linked_metric';
    num := nullif(a ->> 'value_number', '')::numeric;
    if metric is not null and num is not null then
      if metric not in ('weight_kg', 'body_fat_pct', 'waist_cm', 'hips_cm', 'chest_cm', 'arm_cm', 'thigh_cm') then
        raise exception 'unknown metric' using errcode = '22023';
      end if;
      execute format(
        'insert into public.body_metrics (client_id, measured_on, %1$I) values ($1, $2, $3) on conflict (client_id, measured_on) do update set %1$I = excluded.%1$I',
        metric
      ) using ci.client_id, p_on, num;
    end if;
  end loop;

  update public.check_ins set state = 'submitted', submitted_at = now(), review_status = 'new' where id = ci.id;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- RPC: mark the other person's messages in a thread as read; returns how many were marked.
-- ---------------------------------------------------------------------------------------------
create function public.mark_thread_read(p_thread_id uuid) returns int
language plpgsql
set search_path = ''
as $$
declare
  n int;
begin
  update public.messages set read_at = now()
  where thread_id = p_thread_id and read_at is null and sender_id <> (select auth.uid());
  get diagnostics n = row_count;
  return n;
end
$$;

revoke execute on function public.submit_check_in(uuid, jsonb, date) from public, anon;
revoke execute on function public.mark_thread_read(uuid) from public, anon;
grant execute on function public.submit_check_in(uuid, jsonb, date) to authenticated, service_role;
grant execute on function public.mark_thread_read(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Storage: private bucket for message attachments ({client_id}/...). Both people in the conversation may
-- upload and read; nobody else can.
-- ---------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-attachments', 'message-attachments', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy message_attachments_select on storage.objects for select to authenticated
  using (bucket_id = 'message-attachments' and (app.is_client_self(app.path_client_id(name)) or app.coach_owns_client(app.path_client_id(name))));
create policy message_attachments_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'message-attachments' and (app.is_client_self(app.path_client_id(name)) or app.coach_owns_client(app.path_client_id(name))));

-- ---------------------------------------------------------------------------------------------
-- Realtime: new messages and notifications are pushed to the people who can read them (Realtime applies RLS).
-- ---------------------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages, public.notifications;
  end if;
end
$$;
