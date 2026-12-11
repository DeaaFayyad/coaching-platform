-- Video check-ins (PLAN-v4). Additive.
--
-- A coach records a review for a client; the client watches it in the app and may reply with a short video or voice note.
--
--  * video_messages: one video or voice note between a coach and one client. Status:
--      draft -> uploading -> processing -> ready -> published, or failed, or deleted (a blank marker, so used minutes still count).
--    Only the server moves it through uploading, processing, ready and failed (the video provider says what happened). The sender
--    publishes. Until then nobody else can see it.
--  * video_assets: the provider's own ids. SERVER ONLY: anyone who can read a row can read all of its columns, so they live apart.
--  * video_transcripts, video_chapters, video_summaries, video_views, video_comments: everything attached to a video. Each is
--    visible only when the video itself is: their policies look the video up, and that lookup obeys the video's own policy.
--  * video_cost_log: the minutes each video used and what it is estimated to have cost.
--  * video_upload_grants (rate limit) and video_deletions (provider copies still to delete). SERVER ONLY.

-- A video may answer a request; the pair keeps it to that client's own request.
alter table public.coach_requests add constraint coach_requests_id_client_key unique (id, client_id);

-- ---------------------------------------------------------------------------------------------
-- The video
-- ---------------------------------------------------------------------------------------------
create table public.video_messages (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  checkin_id uuid,
  request_id uuid,
  -- The video this one answers.
  parent_id uuid,
  kind text not null check (kind in ('coach_review', 'client_reply', 'live_call')),
  media text not null default 'video' check (media in ('video', 'audio')),
  title text not null default '' check (char_length(title) <= 120),
  note text not null default '' check (char_length(note) <= 2000),
  status text not null default 'draft' check (status in ('draft', 'recording', 'uploading', 'processing', 'ready', 'published', 'failed', 'deleted')),
  -- The sender chose "publish" while the video was still processing.
  publish_when_ready boolean not null default false,
  trim_start_s numeric(7, 2) check (trim_start_s is null or trim_start_s >= 0),
  trim_end_s numeric(7, 2) check (trim_end_s is null or trim_end_s > 0),
  duration_s numeric(7, 2) check (duration_s is null or duration_s >= 0),
  bytes bigint check (bytes is null or bytes >= 0),
  mime_type text check (mime_type is null or char_length(mime_type) <= 100),
  -- Why it failed: a short code, never words from anyone.
  error_code text check (error_code is null or error_code ~ '^[a-z_]{1,40}$'),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  published_at timestamptz,
  retention_until timestamptz not null default (now() + interval '12 months'),
  retention_notice_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, client_id),
  foreign key (checkin_id, client_id) references public.check_ins (id, client_id) on delete set null (checkin_id),
  foreign key (request_id, client_id) references public.coach_requests (id, client_id) on delete set null (request_id),
  foreign key (parent_id, client_id) references public.video_messages (id, client_id) on delete set null (parent_id)
);
create index video_messages_client_idx on public.video_messages (client_id, created_at desc);
create index video_messages_coach_idx on public.video_messages (coach_id, status, created_at desc);
create index video_messages_checkin_idx on public.video_messages (checkin_id) where checkin_id is not null;
create index video_messages_parent_idx on public.video_messages (parent_id) where parent_id is not null;
create index video_messages_retention_idx on public.video_messages (retention_until) where status <> 'deleted';
create trigger video_messages_updated_at before update on public.video_messages for each row execute function app.set_updated_at();

-- A person changes the words, the trim points and whether to publish. Everything else belongs to the server.
create function app.video_messages_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- A reply answers something real: a published review, or a request. (The lookup obeys the sender's own visibility.)
    if not app.is_service() and new.kind = 'client_reply' then
      if new.parent_id is null and new.request_id is null then
        raise exception 'a reply answers a review or a request' using errcode = '42501';
      end if;
      if new.parent_id is not null and not exists (
        select 1 from public.video_messages p
        where p.id = new.parent_id and p.client_id = new.client_id and p.status = 'published' and p.kind <> 'client_reply'
      ) then
        raise exception 'that review cannot be replied to' using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  if not app.is_service() then
    if new.id is distinct from old.id or new.coach_id is distinct from old.coach_id or new.client_id is distinct from old.client_id
       or new.checkin_id is distinct from old.checkin_id or new.request_id is distinct from old.request_id or new.parent_id is distinct from old.parent_id
       or new.kind is distinct from old.kind or new.media is distinct from old.media or new.created_by is distinct from old.created_by
       or new.created_at is distinct from old.created_at or new.duration_s is distinct from old.duration_s or new.bytes is distinct from old.bytes
       or new.mime_type is distinct from old.mime_type or new.error_code is distinct from old.error_code or new.published_at is distinct from old.published_at
       or new.retention_until is distinct from old.retention_until or new.retention_notice_at is distinct from old.retention_notice_at then
      raise exception 'that part of a video is set by the server' using errcode = '42501';
    end if;
    if new.status is distinct from old.status and not (old.status = 'ready' and new.status = 'published') then
      raise exception 'only a finished video can be published' using errcode = '42501';
    end if;
    if (new.trim_start_s is distinct from old.trim_start_s or new.trim_end_s is distinct from old.trim_end_s)
       and old.status not in ('draft', 'recording', 'uploading', 'processing', 'ready') then
      raise exception 'a published video cannot be trimmed' using errcode = '42501';
    end if;
  end if;
  if new.status = 'published' and old.status is distinct from 'published' then
    new.published_at := now();
  end if;
  return new;
end
$$;
create trigger video_messages_guard_trg before insert or update on public.video_messages for each row execute function app.video_messages_guard();

alter table public.video_messages enable row level security;

-- The coach sees their own clients' videos, the client sees theirs. Someone else's video is visible only once published.
create policy video_messages_select on public.video_messages for select to authenticated
  using (
    status <> 'deleted'
    and (((select auth.uid()) = coach_id and app.coach_owns_client(client_id)) or app.is_client_self(client_id))
    and (created_by = (select auth.uid()) or status = 'published')
  );
create policy video_messages_insert on public.video_messages for insert to authenticated
  with check (
    created_by = (select auth.uid()) and status = 'draft' and published_at is null
    and duration_s is null and bytes is null and mime_type is null and error_code is null and retention_notice_at is null
    and retention_until <= now() + interval '13 months'
    and (
      (kind = 'coach_review' and coach_id = (select auth.uid()) and app.coach_owns_client(client_id))
      or (kind = 'client_reply' and app.is_client_self(client_id) and app.is_client_of_coach(coach_id))
    )
  );
create policy video_messages_update on public.video_messages for update to authenticated
  using (created_by = (select auth.uid()) and (app.coach_owns_client(client_id) or app.is_client_self(client_id)))
  with check (created_by = (select auth.uid()) and (app.coach_owns_client(client_id) or app.is_client_self(client_id)));
-- No delete policy: deleting goes through the server so the provider's copy goes too.

-- ---------------------------------------------------------------------------------------------
-- Provider ids and deletions (server only: RLS on, no policies)
-- ---------------------------------------------------------------------------------------------
create table public.video_assets (
  video_id uuid primary key references public.video_messages (id) on delete cascade,
  provider text not null check (provider in ('mux', 'mock')),
  upload_id text unique check (upload_id is null or char_length(upload_id) <= 200),
  asset_id text unique check (asset_id is null or char_length(asset_id) <= 200),
  playback_id text check (playback_id is null or char_length(playback_id) <= 200),
  text_track_id text check (text_track_id is null or char_length(text_track_id) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger video_assets_updated_at before update on public.video_assets for each row execute function app.set_updated_at();
alter table public.video_assets enable row level security;

create table public.video_deletions (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('mux', 'mock')),
  upload_id text,
  asset_id text,
  attempts int not null default 0 check (attempts >= 0),
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index video_deletions_open_idx on public.video_deletions (created_at) where done_at is null;
alter table public.video_deletions enable row level security;

-- Whatever removes an asset row (a deleted video, a deleted client, a script), the provider's copy is queued for deletion.
-- SECURITY DEFINER so that a cascade started by any account can write the queue, which no account can write directly.
create function app.queue_video_deletion() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.asset_id is not null or old.upload_id is not null then
      insert into public.video_deletions (provider, upload_id, asset_id) values (old.provider, old.upload_id, old.asset_id);
    end if;
    return old;
  end if;
  -- A trim replaces the asset: the original, which still holds the parts that were cut off, must go.
  if old.asset_id is not null and new.asset_id is distinct from old.asset_id then
    insert into public.video_deletions (provider, asset_id) values (old.provider, old.asset_id);
  end if;
  return new;
end
$$;
revoke execute on function app.queue_video_deletion() from public, anon, authenticated;
create trigger video_assets_queue_deletion after delete or update of asset_id on public.video_assets for each row execute function app.queue_video_deletion();

create table public.video_upload_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  video_id uuid references public.video_messages (id) on delete set null,
  created_at timestamptz not null default now()
);
create index video_upload_grants_user_idx on public.video_upload_grants (user_id, created_at desc);
alter table public.video_upload_grants enable row level security;

-- ---------------------------------------------------------------------------------------------
-- Transcript (also the captions)
-- ---------------------------------------------------------------------------------------------
create table public.video_transcripts (
  video_id uuid primary key references public.video_messages (id) on delete cascade,
  language text not null default 'en' check (char_length(language) between 2 and 12),
  text text not null default '' check (char_length(text) <= 60000),
  vtt text not null default '' check (char_length(vtt) <= 120000),
  status text not null default 'pending' check (status in ('pending', 'ready', 'failed', 'unavailable')),
  source text not null default 'provider' check (source in ('provider', 'stt', 'coach')),
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger video_transcripts_updated_at before update on public.video_transcripts for each row execute function app.set_updated_at();
create function app.video_transcripts_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;
  if new.video_id is distinct from old.video_id or new.language is distinct from old.language or new.status is distinct from old.status
     or new.created_at is distinct from old.created_at then
    raise exception 'only the words of a transcript can be corrected' using errcode = '42501';
  end if;
  new.source := 'coach';
  new.edited_at := now();
  return new;
end
$$;
create trigger video_transcripts_guard_trg before update on public.video_transcripts for each row execute function app.video_transcripts_guard();
alter table public.video_transcripts enable row level security;
create policy video_transcripts_select on public.video_transcripts for select to authenticated
  using (exists (select 1 from public.video_messages v where v.id = video_id));
create policy video_transcripts_update on public.video_transcripts for update to authenticated
  using (exists (select 1 from public.video_messages v where v.id = video_id and v.coach_id = (select auth.uid())))
  with check (exists (select 1 from public.video_messages v where v.id = video_id and v.coach_id = (select auth.uid())));

-- ---------------------------------------------------------------------------------------------
-- Chapters (a coach's marked moments and data moments; AI suggestions stay hidden until approved)
-- ---------------------------------------------------------------------------------------------
create table public.video_chapters (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.video_messages (id) on delete cascade,
  start_s numeric(7, 2) not null check (start_s >= 0),
  title text not null check (char_length(title) between 1 and 80),
  -- Which piece of data the coach was talking about: a kind and ids, never free text.
  data_ref jsonb check (data_ref is null or (jsonb_typeof(data_ref) = 'object' and pg_column_size(data_ref) < 600)),
  source text not null default 'coach' check (source in ('coach', 'ai')),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);
create index video_chapters_video_idx on public.video_chapters (video_id, start_s);
create trigger video_chapters_immutable before update on public.video_chapters for each row execute function app.immutable_columns('id', 'video_id', 'source', 'created_at');
alter table public.video_chapters enable row level security;
create policy video_chapters_select on public.video_chapters for select to authenticated
  using (exists (select 1 from public.video_messages v where v.id = video_id and (v.coach_id = (select auth.uid()) or video_chapters.source = 'coach' or video_chapters.approved)));
create policy video_chapters_insert on public.video_chapters for insert to authenticated
  with check ((source = 'coach' or not approved) and exists (select 1 from public.video_messages v where v.id = video_id and v.coach_id = (select auth.uid())));
create policy video_chapters_update on public.video_chapters for update to authenticated
  using (exists (select 1 from public.video_messages v where v.id = video_id and v.coach_id = (select auth.uid())))
  with check (exists (select 1 from public.video_messages v where v.id = video_id and v.coach_id = (select auth.uid())));
create policy video_chapters_delete on public.video_chapters for delete to authenticated
  using (exists (select 1 from public.video_messages v where v.id = video_id and v.coach_id = (select auth.uid())));

-- ---------------------------------------------------------------------------------------------
-- Summary and action items (AI drafts a coach approves)
-- ---------------------------------------------------------------------------------------------
create table public.video_summaries (
  video_id uuid primary key references public.video_messages (id) on delete cascade,
  suggested_title text not null default '' check (char_length(suggested_title) <= 120),
  summary jsonb not null default '[]'::jsonb check (jsonb_typeof(summary) = 'array' and pg_column_size(summary) < 8000),
  action_items jsonb not null default '[]'::jsonb check (jsonb_typeof(action_items) = 'array' and pg_column_size(action_items) < 8000),
  ai_insight_id uuid references public.ai_insights (id) on delete set null,
  approved_by_coach boolean not null default false,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger video_summaries_updated_at before update on public.video_summaries for each row execute function app.set_updated_at();
-- The database stamps when it was approved; a new draft is never already approved.
create function app.video_summaries_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and not app.is_service() and (new.video_id is distinct from old.video_id or new.created_at is distinct from old.created_at) then
    raise exception 'a summary stays with its video' using errcode = '42501';
  end if;
  if not new.approved_by_coach then
    new.approved_at := null;
  elsif tg_op = 'INSERT' or not old.approved_by_coach then
    new.approved_at := now();
  else
    new.approved_at := old.approved_at;
  end if;
  return new;
end
$$;
create trigger video_summaries_guard_trg before insert or update on public.video_summaries for each row execute function app.video_summaries_guard();
alter table public.video_summaries enable row level security;
create policy video_summaries_select on public.video_summaries for select to authenticated
  using (exists (select 1 from public.video_messages v where v.id = video_id and (v.coach_id = (select auth.uid()) or video_summaries.approved_by_coach)));
create policy video_summaries_insert on public.video_summaries for insert to authenticated
  with check (not approved_by_coach and exists (select 1 from public.video_messages v where v.id = video_id and v.coach_id = (select auth.uid())));
create policy video_summaries_update on public.video_summaries for update to authenticated
  using (exists (select 1 from public.video_messages v where v.id = video_id and v.coach_id = (select auth.uid())))
  with check (exists (select 1 from public.video_messages v where v.id = video_id and v.coach_id = (select auth.uid())));
create policy video_summaries_delete on public.video_summaries for delete to authenticated
  using (exists (select 1 from public.video_messages v where v.id = video_id and v.coach_id = (select auth.uid())));

-- ---------------------------------------------------------------------------------------------
-- Watching
-- ---------------------------------------------------------------------------------------------
create table public.video_views (
  video_id uuid not null references public.video_messages (id) on delete cascade,
  viewer_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  first_viewed_at timestamptz not null default now(),
  last_viewed_at timestamptz not null default now(),
  watched_seconds numeric(7, 2) not null default 0 check (watched_seconds >= 0),
  completed boolean not null default false,
  last_position_s numeric(7, 2) not null default 0 check (last_position_s >= 0),
  primary key (video_id, viewer_id)
);
create index video_views_viewer_idx on public.video_views (viewer_id);
-- Watched time only grows, finished stays finished, and the first viewing keeps its date.
create function app.video_views_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not app.is_service() then
    if new.video_id is distinct from old.video_id or new.viewer_id is distinct from old.viewer_id or new.first_viewed_at is distinct from old.first_viewed_at then
      raise exception 'only progress can change' using errcode = '42501';
    end if;
    new.watched_seconds := greatest(old.watched_seconds, new.watched_seconds);
    new.completed := old.completed or new.completed;
  end if;
  new.last_viewed_at := now();
  return new;
end
$$;
create trigger video_views_guard_trg before update on public.video_views for each row execute function app.video_views_guard();
alter table public.video_views enable row level security;
create policy video_views_select on public.video_views for select to authenticated
  using (viewer_id = (select auth.uid()) or exists (select 1 from public.video_messages v where v.id = video_id and v.coach_id = (select auth.uid())));
create policy video_views_insert on public.video_views for insert to authenticated
  with check (viewer_id = (select auth.uid()) and exists (select 1 from public.video_messages v where v.id = video_id));
create policy video_views_update on public.video_views for update to authenticated
  using (viewer_id = (select auth.uid()) and exists (select 1 from public.video_messages v where v.id = video_id))
  with check (viewer_id = (select auth.uid()) and exists (select 1 from public.video_messages v where v.id = video_id));

-- ---------------------------------------------------------------------------------------------
-- Comments at a moment in the video
-- ---------------------------------------------------------------------------------------------
create table public.video_comments (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.video_messages (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  author_role text not null check (author_role in ('coach', 'client')),
  t_s numeric(7, 2) not null check (t_s >= 0),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index video_comments_video_idx on public.video_comments (video_id, t_s);
alter table public.video_comments enable row level security;
create policy video_comments_select on public.video_comments for select to authenticated
  using (exists (select 1 from public.video_messages v where v.id = video_id));
create policy video_comments_insert on public.video_comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.video_messages v
      where v.id = video_id
        and ((video_comments.author_role = 'coach' and v.coach_id = (select auth.uid()))
          or (video_comments.author_role = 'client' and app.is_client_self(v.client_id) and v.status = 'published'))
    )
  );
create policy video_comments_delete on public.video_comments for delete to authenticated
  using (author_id = (select auth.uid()) and exists (select 1 from public.video_messages v where v.id = video_id));

-- ---------------------------------------------------------------------------------------------
-- Minutes and estimated cost (written by the server; the coach reads their own)
-- ---------------------------------------------------------------------------------------------
create table public.video_cost_log (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  video_id uuid references public.video_messages (id) on delete set null,
  provider text not null check (provider in ('mux', 'mock')),
  kind text not null check (kind in ('processing', 'transcription', 'live')),
  minutes numeric(9, 2) not null check (minutes >= 0),
  est_cost_usd numeric(10, 5) not null default 0 check (est_cost_usd >= 0),
  created_at timestamptz not null default now()
);
create index video_cost_log_coach_idx on public.video_cost_log (coach_id, created_at desc);
-- One processing line per video, so a webhook delivered twice does not count the minutes twice.
create unique index video_cost_log_once_idx on public.video_cost_log (video_id, kind) where video_id is not null;
alter table public.video_cost_log enable row level security;
create policy video_cost_log_select on public.video_cost_log for select to authenticated
  using (coach_id = (select auth.uid()) and app.is_coach());
