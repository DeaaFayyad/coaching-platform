-- Phase 6 privacy fix (DECISIONS.md D-104): a coach's private notes on a check-in lived in a COLUMN of `check_ins`,
-- a table the client is allowed to read. Row-level security hides rows, not columns, so the client could read them
-- through the API even though the app promised "only you can see these". They move to a coach-only table.

create table public.check_in_notes (
  check_in_id uuid primary key,
  client_id uuid not null,
  coach_id uuid not null references public.coaches (id) on delete cascade,
  notes text not null default '' check (char_length(notes) <= 4000),
  updated_at timestamptz not null default now(),
  foreign key (check_in_id, client_id) references public.check_ins (id, client_id) on delete cascade
);

alter table public.check_in_notes enable row level security;
create policy check_in_notes_all on public.check_in_notes for all to authenticated
  using (app.coach_owns_client(client_id) and coach_id = (select auth.uid()))
  with check (app.coach_owns_client(client_id) and coach_id = (select auth.uid()));

create trigger check_in_notes_updated_at before update on public.check_in_notes for each row execute function app.set_updated_at();
create trigger check_in_notes_immutable before update on public.check_in_notes for each row execute function app.immutable_columns('check_in_id', 'client_id', 'coach_id');

insert into public.check_in_notes (check_in_id, client_id, coach_id, notes)
select id, client_id, coach_id, coach_notes from public.check_ins where coach_notes <> '';

alter table public.check_ins drop column coach_notes;

-- The guard no longer needs to protect that column.
create or replace function app.check_ins_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;

  if app.my_role() = 'client' then
    if (new.id, new.client_id, new.coach_id, new.form_id, new.schedule_id, new.due_on, new.form_snapshot, new.reviewed_at, new.reviewed_by)
       is distinct from
       (old.id, old.client_id, old.coach_id, old.form_id, old.schedule_id, old.due_on, old.form_snapshot, old.reviewed_at, old.reviewed_by) then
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
