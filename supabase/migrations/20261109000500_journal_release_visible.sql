-- A client must be able to learn, accurately, when their coach can read what they share (D-126). coach_settings is the
-- coach's own table, so this is a reviewed definer function that returns one word for the CALLING client's own coach
-- and nothing else. A coach or a stranger gets the default, which tells them nothing.
create function app.my_journal_release() returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select s.journal_release from public.clients c join public.coach_settings s on s.coach_id = c.coach_id where c.profile_id = auth.uid()),
    'at_check_in'
  )
$$;

create function public.my_journal_release() returns text
language sql stable
set search_path = ''
as $$ select app.my_journal_release() $$;

revoke execute on function app.my_journal_release() from public, anon;
grant execute on function app.my_journal_release() to authenticated, service_role;
revoke execute on function public.my_journal_release() from public, anon;
grant execute on function public.my_journal_release() to authenticated, service_role;
