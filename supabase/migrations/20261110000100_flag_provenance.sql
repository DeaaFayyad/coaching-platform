-- Where a safety flag came from, and a hard stop on flags made from private writing (D-143).
--
-- A note marked "Just for me" is shown the client's own support numbers and nothing else: it must never put anything in
-- front of the coach. The server already never screens it for the coach, and this makes the database refuse it too, so a
-- future code change cannot quietly turn a private note into a coach-visible flag.
--
-- `via` says how a flag came to exist:
--   text     the rules found a phrase in something the coach can read (a check-in answer, a message, a shared note)
--   ai       the model found a category in a check-in the coach can read (still the coach's own session)
--   request  the client asked: "I need help now", or "Let [coach] know" after a private note. No text is attached.
--
-- Additive: one column, one trigger function, and the immutable-columns trigger re-created to include the new column.

alter table public.attention_flags add column via text not null default 'text' check (via in ('text', 'request', 'ai'));

update public.attention_flags set via = 'ai' where detected_by = 'llm';
update public.attention_flags set via = 'request' where matched = 'asked for help';

-- Runs as the table owner so the answer does not depend on what the caller may read: a coach cannot see a private note, and
-- that must not make it look like "no note" to the check.
create function app.guard_flag_source() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.via = 'request' then
    -- Only the server, acting for a client who asked, can write one. A signed-in coach cannot make one up.
    if (select auth.uid()) is not null then
      raise exception 'a request for help is written by the server only' using errcode = '42501';
    end if;
    if new.source_type = 'journal' and not exists (select 1 from public.journal_entries j where j.id = new.source_id and j.client_id = new.client_id) then
      raise exception 'that note does not belong to this client' using errcode = '23514';
    end if;
    if new.source_type = 'quick_log' and not exists (select 1 from public.quick_logs q where q.id = new.source_id and q.client_id = new.client_id) then
      raise exception 'that log does not belong to this client' using errcode = '23514';
    end if;
    return new;
  end if;

  if new.source_type = 'journal' and not exists (select 1 from public.journal_entries j where j.id = new.source_id and j.client_id = new.client_id and j.visibility = 'coach') then
    raise exception 'a note marked Just for me cannot raise a flag' using errcode = '42501';
  end if;
  if new.source_type = 'quick_log' and not exists (select 1 from public.quick_logs q where q.id = new.source_id and q.client_id = new.client_id and q.visibility = 'coach') then
    raise exception 'a log marked Just for me cannot raise a flag' using errcode = '42501';
  end if;
  return new;
end
$$;

revoke execute on function app.guard_flag_source() from public, anon, authenticated;

create trigger attention_flags_guard_source before insert on public.attention_flags
  for each row execute function app.guard_flag_source();

drop trigger attention_flags_immutable on public.attention_flags;
create trigger attention_flags_immutable before update on public.attention_flags
  for each row execute function app.immutable_columns('id', 'coach_id', 'client_id', 'source_type', 'source_id', 'category', 'detected_by', 'via');
