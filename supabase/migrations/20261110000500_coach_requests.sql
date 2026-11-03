-- Coach Requests (PLAN-v3 Part 5). Additive.
--
-- A coach asks a client for something specific (a form-check video, a photo, a warm-up breakdown, a weigh-in, a written answer) and the
-- client is reminded in context until it is done.
--
--  * request_templates: a coach's reusable requests ("Bench press form video").
--  * coach_requests: one request to one client (sending to several clients makes several rows sharing a batch_id). Status:
--    open -> submitted -> reviewed | needs_redo -> (submitted again) -> closed. The database moves it along when an answer arrives or is
--    reviewed (app.sync_request_status), so neither side can set a status the other did not earn.
--  * request_submissions: the client's answer: a video, a photo, text or a number. Media is PRIVATE (`request-media` bucket, signed URLs);
--    the coach only ever sees finished uploads. The coach's review (verdict and comment) lives on the same row, and each side can
--    change only its own part (app.request_submissions_guard).
--  * request_events: what the client did with a reminder (shown, passed, later, "I can't" with a reason chip). Counts and fixed reasons
--    only, never free text, so it can be analysed without reading anyone's words.
--  * request_suggestions: which suggestions a coach has sent or dismissed (the suggestions themselves are worked out from facts and
--    never read any photo or video). The coach approves every request; nothing is sent automatically.
-- The AI has no path to any of it: it reads only what the app's own data functions pass it, and none of them include request media.

-- ---------------------------------------------------------------------------------------------
-- Templates
-- ---------------------------------------------------------------------------------------------
create table public.request_templates (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  type text not null check (type in ('form_check_video', 'photo', 'warmup_breakdown', 'posing_video', 'weigh_in', 'reflection', 'meal_photo', 'custom')),
  title text not null check (char_length(title) between 1 and 120),
  instructions text not null default '' check (char_length(instructions) <= 1500),
  exercise_label text not null default '' check (char_length(exercise_label) <= 120),
  example_url text check (example_url is null or (char_length(example_url) <= 500 and example_url ~* '^https://')),
  due_kind text not null default 'no_rush' check (due_kind in ('this_session', 'by_date', 'no_rush')),
  reminder_mode text not null default 'today_screen' check (reminder_mode in ('at_exercise', 'any_workout', 'end_of_workout', 'today_screen', 'next_check_in')),
  repeat_until_done boolean not null default false,
  repeat_cap int not null default 3 check (repeat_cap between 1 and 10),
  created_at timestamptz not null default now()
);
create index request_templates_coach_idx on public.request_templates (coach_id, created_at desc);
alter table public.request_templates enable row level security;
create policy request_templates_all on public.request_templates for all to authenticated
  using (coach_id = (select auth.uid()) and app.is_coach()) with check (coach_id = (select auth.uid()) and app.is_coach());

-- ---------------------------------------------------------------------------------------------
-- Requests
-- ---------------------------------------------------------------------------------------------
create table public.coach_requests (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  -- Requests sent together to several clients share this.
  batch_id uuid,
  template_id uuid references public.request_templates (id) on delete set null,
  type text not null check (type in ('form_check_video', 'photo', 'warmup_breakdown', 'posing_video', 'weigh_in', 'reflection', 'meal_photo', 'custom')),
  title text not null check (char_length(title) between 1 and 120),
  instructions text not null default '' check (char_length(instructions) <= 1500),
  exercise_id uuid references public.exercises (id) on delete set null,
  exercise_label text not null default '' check (char_length(exercise_label) <= 120),
  example_url text check (example_url is null or (char_length(example_url) <= 500 and example_url ~* '^https://')),
  due_kind text not null default 'no_rush' check (due_kind in ('this_session', 'by_date', 'no_rush')),
  due_on date,
  reminder_mode text not null default 'today_screen' check (reminder_mode in ('at_exercise', 'any_workout', 'end_of_workout', 'today_screen', 'next_check_in')),
  repeat_until_done boolean not null default false,
  -- The most times one request is brought up in one workout. Kind of a promise to the client: it never nags.
  repeat_cap int not null default 3 check (repeat_cap between 1 and 10),
  status text not null default 'open' check (status in ('open', 'submitted', 'reviewed', 'needs_redo', 'closed')),
  origin text not null default 'coach' check (origin in ('coach', 'suggestion')),
  session_id uuid references public.workout_sessions (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  check (due_kind <> 'by_date' or due_on is not null)
);
create index coach_requests_client_idx on public.coach_requests (client_id, status, created_at desc);
create index coach_requests_coach_idx on public.coach_requests (coach_id, status, updated_at desc);
create trigger coach_requests_updated_at before update on public.coach_requests for each row execute function app.set_updated_at();
create trigger coach_requests_immutable before update on public.coach_requests for each row execute function app.immutable_columns('id', 'coach_id', 'client_id', 'created_at');
alter table public.coach_requests enable row level security;
create policy coach_requests_select on public.coach_requests for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy coach_requests_insert on public.coach_requests for insert to authenticated
  with check (coach_id = (select auth.uid()) and app.coach_owns_client(client_id) and status = 'open');
create policy coach_requests_update on public.coach_requests for update to authenticated
  using (app.coach_owns_client(client_id)) with check (app.coach_owns_client(client_id));
create policy coach_requests_delete on public.coach_requests for delete to authenticated
  using (app.coach_owns_client(client_id));

-- ---------------------------------------------------------------------------------------------
-- Submissions (the client's answer) and the coach's review of them
-- ---------------------------------------------------------------------------------------------
create table public.request_submissions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.coach_requests (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  kind text not null check (kind in ('video', 'photo', 'text', 'number')),
  body text not null default '' check (char_length(body) <= 2000),
  value numeric(7, 2) check (value is null or value between 0 and 100000),
  unit text check (unit is null or unit in ('kg', 'cm')),
  storage_path text unique check (storage_path is null or char_length(storage_path) between 1 and 300),
  thumb_path text check (thumb_path is null or char_length(thumb_path) <= 300),
  mime_type text check (mime_type is null or mime_type in ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm')),
  bytes bigint check (bytes is null or bytes between 1 and 104857600),
  duration_seconds numeric(6, 1) check (duration_seconds is null or duration_seconds between 0 and 600),
  -- Media is 'pending' until the file has really arrived; text and numbers are complete as soon as they are saved.
  status text not null default 'uploaded' check (status in ('pending', 'uploaded')),
  verdict text check (verdict is null or verdict in ('looks_good', 'redo')),
  review_comment text not null default '' check (char_length(review_comment) <= 500),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (kind in ('video', 'photo') and storage_path is not null and mime_type is not null and bytes is not null and (kind = 'photo') = (mime_type like 'image/%'))
    or (kind = 'text' and storage_path is null and char_length(btrim(body)) >= 1)
    or (kind = 'number' and storage_path is null and value is not null)
  ),
  check (kind in ('video', 'photo') or status = 'uploaded'),
  -- A coach can only review a finished answer.
  check (verdict is null or status = 'uploaded')
);
create index request_submissions_request_idx on public.request_submissions (request_id, created_at);
create index request_submissions_client_idx on public.request_submissions (client_id, created_at desc);

-- Each side may change only its own part: the client finishes an upload, the coach reviews. Service work may do anything.
create function app.request_submissions_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;
  if new.id is distinct from old.id or new.request_id is distinct from old.request_id or new.client_id is distinct from old.client_id
     or new.kind is distinct from old.kind or new.body is distinct from old.body or new.value is distinct from old.value or new.unit is distinct from old.unit
     or new.storage_path is distinct from old.storage_path or new.mime_type is distinct from old.mime_type or new.bytes is distinct from old.bytes
     or new.duration_seconds is distinct from old.duration_seconds or new.created_at is distinct from old.created_at then
    raise exception 'a submission cannot be changed once sent' using errcode = '42501';
  end if;
  if app.my_role()::text = 'coach' then
    if new.status is distinct from old.status or new.thumb_path is distinct from old.thumb_path then
      raise exception 'only the client finishes an upload' using errcode = '42501';
    end if;
    if new.verdict is distinct from old.verdict or new.review_comment is distinct from old.review_comment then
      new.reviewed_at := now();
    end if;
  else
    if new.verdict is distinct from old.verdict or new.review_comment is distinct from old.review_comment or new.reviewed_at is distinct from old.reviewed_at then
      raise exception 'only the coach reviews' using errcode = '42501';
    end if;
    if new.status is distinct from old.status and not (old.status = 'pending' and new.status = 'uploaded') then
      raise exception 'an upload only goes from pending to uploaded' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;
create trigger request_submissions_guard_trg before update on public.request_submissions for each row execute function app.request_submissions_guard();

-- The request's status follows its answers. SECURITY DEFINER because neither the client nor the coach may set a status directly
-- that they did not earn: it reads and updates only the one request the submission belongs to, and returns nothing to the caller.
create function app.sync_request_status() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Taking an answer back (before it is reviewed) puts the request back to waiting, if nothing else answers it.
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.request_submissions s where s.request_id = old.request_id and s.status = 'uploaded') then
      update public.coach_requests set status = 'open', updated_at = now() where id = old.request_id and status = 'submitted';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' or old.status is distinct from new.status or old.verdict is distinct from new.verdict then
    if new.status = 'uploaded' and new.verdict is null then
      update public.coach_requests set status = 'submitted', updated_at = now() where id = new.request_id and status in ('open', 'needs_redo', 'submitted');
    elsif new.verdict = 'looks_good' then
      update public.coach_requests set status = 'reviewed', updated_at = now() where id = new.request_id and status in ('submitted', 'needs_redo', 'reviewed');
    elsif new.verdict = 'redo' then
      update public.coach_requests set status = 'needs_redo', updated_at = now() where id = new.request_id and status in ('submitted', 'reviewed', 'needs_redo');
    end if;
  end if;
  return new;
end
$$;
revoke execute on function app.sync_request_status() from public, anon, authenticated;
create trigger request_submissions_sync after insert or update or delete on public.request_submissions for each row execute function app.sync_request_status();

alter table public.request_submissions enable row level security;
create policy request_submissions_select on public.request_submissions for select to authenticated
  using (app.is_client_self(client_id) or (app.coach_owns_client(client_id) and status = 'uploaded'));
-- A client answers only their own request, only while it is waiting for an answer, media starts as pending, and an answer never
-- arrives already reviewed (the review columns are the coach's).
create policy request_submissions_insert on public.request_submissions for insert to authenticated
  with check (
    app.is_client_self(client_id)
    and verdict is null and review_comment = '' and reviewed_at is null
    and (kind in ('text', 'number') or (status = 'pending' and (storage.foldername(storage_path))[1] = client_id::text))
    and exists (select 1 from public.coach_requests r where r.id = request_id and r.client_id = request_submissions.client_id and r.status in ('open', 'submitted', 'needs_redo'))
  );
create policy request_submissions_update on public.request_submissions for update to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id))
  with check (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy request_submissions_delete on public.request_submissions for delete to authenticated
  using (app.is_client_self(client_id));

-- ---------------------------------------------------------------------------------------------
-- Events: what a client did with a reminder. Fixed words only.
-- ---------------------------------------------------------------------------------------------
create table public.request_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.coach_requests (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  session_id uuid references public.workout_sessions (id) on delete set null,
  kind text not null check (kind in ('shown', 'passed', 'later', 'cant', 'started')),
  reason text check (reason is null or reason in ('no_space', 'no_camera_setup', 'injured', 'need_example', 'other')),
  surface text not null check (surface in ('today', 'exercise', 'workout', 'end_of_workout', 'finish', 'check_in')),
  created_at timestamptz not null default now(),
  check (reason is null or kind = 'cant')
);
create index request_events_request_idx on public.request_events (request_id, created_at desc);
create index request_events_session_idx on public.request_events (session_id, request_id);
alter table public.request_events enable row level security;
create policy request_events_select on public.request_events for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy request_events_insert on public.request_events for insert to authenticated
  with check (
    app.is_client_self(client_id)
    and exists (select 1 from public.coach_requests r where r.id = request_id and r.client_id = request_events.client_id)
  );

-- ---------------------------------------------------------------------------------------------
-- Suggestions a coach has acted on (so a dismissed one does not come back)
-- ---------------------------------------------------------------------------------------------
create table public.request_suggestions (
  coach_id uuid not null references public.coaches (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 80),
  decision text not null check (decision in ('sent', 'dismissed')),
  created_at timestamptz not null default now(),
  primary key (client_id, key)
);
alter table public.request_suggestions enable row level security;
create policy request_suggestions_all on public.request_suggestions for all to authenticated
  using (coach_id = (select auth.uid()) and app.coach_owns_client(client_id))
  with check (coach_id = (select auth.uid()) and app.coach_owns_client(client_id));

-- ---------------------------------------------------------------------------------------------
-- The private bucket: `<client id>/<request id>/<submission id>.<ext>`. Same rule as session media.
-- ---------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('request-media', 'request-media', false, 104857600, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy request_media_objects_select on storage.objects for select to authenticated
  using (bucket_id = 'request-media' and (app.is_client_self(app.path_client_id(name)) or app.coach_owns_client(app.path_client_id(name))));
create policy request_media_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'request-media' and app.is_client_self(app.path_client_id(name)));
create policy request_media_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'request-media' and app.is_client_self(app.path_client_id(name)));
