-- Branding (D-112). Additive only.
--
--  * `coaches.short_name`: what a client sees in the app header when the business name is too long for a phone.
--  * `coaches.logo_path`: already existed, unused. It must now point inside the coach's own folder of the new bucket.
--  * The `branding` bucket is PUBLIC on purpose: a logo has to load in an email and before anyone has signed in.
--    Everything that makes that safe is here instead: only a coach can write, only into a folder named after their
--    own id, images only (no SVG, which can carry script), and small (the browser also re-encodes before upload).

alter table public.coaches
  add column short_name text check (short_name is null or char_length(short_name) between 1 and 30),
  add constraint coaches_logo_path_own_folder check (logo_path is null or logo_path like id::text || '/%');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('branding', 'branding', true, 524288, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Reading a public object needs no policy; these let a coach see, replace and remove their own files.
create policy branding_objects_select on storage.objects for select to authenticated
  using (bucket_id = 'branding' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy branding_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and app.is_coach() and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy branding_objects_update on storage.objects for update to authenticated
  using (bucket_id = 'branding' and app.is_coach() and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'branding' and app.is_coach() and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy branding_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'branding' and app.is_coach() and (storage.foldername(name))[1] = (select auth.uid())::text);
