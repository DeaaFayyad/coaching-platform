-- Hevy-style training and session media (PLAN-v3 Part 4). Additive.
--
--  * workout_sessions gains a description and `repeat_of` ("Repeat this workout" remembers where the plan came from).
--  * workout_exercise_notes: a client's note on one exercise in one session, and whether they skipped it.
--  * session_media: photos and videos a client attaches to a whole session or to one exercise (and set). PRIVATE: the client
--    and their own coach read them, nobody else, and files live in the private `session-media` bucket behind signed URLs.
--  * session_media_comments: the coach's comment on a piece of media (and the client's reply).
--  * Storage: `<client id>/<session id>/<media id>.<ext>`, the same folder rule as progress photos.
-- The AI has no path to any of it: it reads only what the app's own data functions pass it, and none of them include media.

alter table public.workout_sessions
  add column description text not null default '' check (char_length(description) <= 1000),
  add column repeat_of uuid references public.workout_sessions (id) on delete set null;

-- ---------------------------------------------------------------------------------------------
-- A client's note on an exercise within a session
-- ---------------------------------------------------------------------------------------------
create table public.workout_exercise_notes (
  session_id uuid not null,
  client_id uuid not null,
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  note text not null default '' check (char_length(note) <= 500),
  skipped boolean not null default false,
  primary key (session_id, exercise_id),
  foreign key (session_id, client_id) references public.workout_sessions (id, client_id) on delete cascade
);
alter table public.workout_exercise_notes enable row level security;
create policy workout_exercise_notes_select on public.workout_exercise_notes for select to authenticated
  using (app.is_client_self(client_id) or app.coach_owns_client(client_id));
create policy workout_exercise_notes_write on public.workout_exercise_notes for all to authenticated
  using (app.is_client_self(client_id)) with check (app.is_client_self(client_id));

-- ---------------------------------------------------------------------------------------------
-- Session media
-- ---------------------------------------------------------------------------------------------
create table public.session_media (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null,
  session_id uuid not null,
  exercise_id uuid references public.exercises (id) on delete set null,
  set_number int check (set_number between 1 and 100),
  kind text not null check (kind in ('photo', 'video')),
  storage_path text not null unique check (char_length(storage_path) between 1 and 300),
  thumb_path text check (thumb_path is null or char_length(thumb_path) <= 300),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm')),
  bytes bigint not null check (bytes between 1 and 104857600),
  duration_seconds numeric(6, 1) check (duration_seconds is null or duration_seconds between 0 and 600),
  -- 'pending' until the file has really arrived in storage; the coach only ever sees 'uploaded' ones.
  status text not null default 'pending' check (status in ('pending', 'uploaded')),
  caption text not null default '' check (char_length(caption) <= 300),
  created_at timestamptz not null default now(),
  foreign key (session_id, client_id) references public.workout_sessions (id, client_id) on delete cascade,
  check ((kind = 'photo') = (mime_type like 'image/%'))
);
create index session_media_session_idx on public.session_media (session_id);
create index session_media_client_idx on public.session_media (client_id, created_at desc);
create trigger session_media_immutable before update on public.session_media
  for each row execute function app.immutable_columns('id', 'client_id', 'session_id', 'exercise_id', 'set_number', 'kind', 'storage_path', 'mime_type', 'bytes', 'created_at');
alter table public.session_media enable row level security;
create policy session_media_select on public.session_media for select to authenticated
  using (app.is_client_self(client_id) or (app.coach_owns_client(client_id) and status = 'uploaded'));
create policy session_media_insert on public.session_media for insert to authenticated
  with check (app.is_client_self(client_id) and status = 'pending' and (storage.foldername(storage_path))[1] = client_id::text);
create policy session_media_update on public.session_media for update to authenticated
  using (app.is_client_self(client_id)) with check (app.is_client_self(client_id));
create policy session_media_delete on public.session_media for delete to authenticated
  using (app.is_client_self(client_id));

create table public.session_media_comments (
  id uuid primary key default gen_random_uuid(),
  media_id uuid not null references public.session_media (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  author_role text not null check (author_role in ('coach', 'client')),
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index session_media_comments_media_idx on public.session_media_comments (media_id, created_at);
alter table public.session_media_comments enable row level security;
-- Whoever can see the media (under their own row-level security) can read its comments and add their own.
create policy session_media_comments_select on public.session_media_comments for select to authenticated
  using (exists (select 1 from public.session_media m where m.id = media_id));
create policy session_media_comments_insert on public.session_media_comments for insert to authenticated
  with check (
    author_id = (select auth.uid()) and author_role = app.my_role()::text
    and exists (select 1 from public.session_media m where m.id = media_id and m.status = 'uploaded')
  );
create policy session_media_comments_delete on public.session_media_comments for delete to authenticated
  using (author_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- The private bucket: images and short videos, 100 MB at most, a client's own folder only
-- ---------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('session-media', 'session-media', false, 104857600, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy session_media_objects_select on storage.objects for select to authenticated
  using (bucket_id = 'session-media' and (app.is_client_self(app.path_client_id(name)) or app.coach_owns_client(app.path_client_id(name))));
create policy session_media_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'session-media' and app.is_client_self(app.path_client_id(name)));
create policy session_media_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'session-media' and app.is_client_self(app.path_client_id(name)));

-- ---------------------------------------------------------------------------------------------
-- Title, description and per-exercise notes, saved right after the sets (same caller, same row-level security)
-- ---------------------------------------------------------------------------------------------
create function public.save_workout_extras(p_session_id uuid, p_title text, p_description text, p_exercise_notes jsonb) returns void
language plpgsql
set search_path = ''
as $$
declare
  cid uuid;
begin
  select s.client_id into cid from public.workout_sessions s where s.id = p_session_id;
  if cid is null then
    raise exception 'session not found' using errcode = '42501';
  end if;
  update public.workout_sessions
  set title = coalesce(nullif(btrim(p_title), ''), title), description = coalesce(p_description, '')
  where id = p_session_id and app.is_client_self(client_id);
  if not found then
    raise exception 'session not found' using errcode = '42501';
  end if;
  delete from public.workout_exercise_notes where session_id = p_session_id;
  insert into public.workout_exercise_notes (session_id, client_id, exercise_id, note, skipped)
  select p_session_id, cid, (x ->> 'exercise_id')::uuid, left(coalesce(x ->> 'note', ''), 500), coalesce((x ->> 'skipped')::boolean, false)
  from jsonb_array_elements(coalesce(p_exercise_notes, '[]'::jsonb)) x
  where coalesce(x ->> 'note', '') <> '' or coalesce((x ->> 'skipped')::boolean, false);
end
$$;
revoke execute on function public.save_workout_extras(uuid, text, text, jsonb) from public, anon;
grant execute on function public.save_workout_extras(uuid, text, text, jsonb) to authenticated, service_role;
