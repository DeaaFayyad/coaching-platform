-- Sets for every kind of exercise (PLAN-v3 Part 3, used by the session screen in Part 4). Additive.
--
--  * workout_sets gains duration_seconds, distance_m and set_type (normal / warmup / drop / failure). `is_warmup` stays, and is
--    kept equal to (set_type = 'warmup'), so every existing query and the PR rules keep working.
--  * For assisted bodyweight exercises weight_kg holds the ASSISTANCE; for weighted bodyweight it holds the ADDED load. The
--    exercise's type says which, so no negative weights are needed.
--  * pr_type gains the records the new kinds of exercise can set.
--  * save_workout is replaced with the same signature, so existing callers and grants are unchanged.

alter type public.pr_type add value if not exists 'best_set_volume';
alter type public.pr_type add value if not exists 'max_duration';
alter type public.pr_type add value if not exists 'max_distance';
alter type public.pr_type add value if not exists 'min_assist';

alter table public.workout_sets
  add column duration_seconds int check (duration_seconds is null or duration_seconds between 0 and 86400),
  add column distance_m numeric(9, 1) check (distance_m is null or distance_m between 0 and 999000),
  add column set_type text not null default 'normal' check (set_type in ('normal', 'warmup', 'drop', 'failure'));

update public.workout_sets set set_type = 'warmup' where is_warmup;

create or replace function public.save_workout(p_session_id uuid, p_notes text, p_sets jsonb, p_prs jsonb) returns void
language plpgsql
set search_path = ''
as $$
declare
  cid uuid;
  performed date;
begin
  if jsonb_typeof(p_sets) is distinct from 'array' or jsonb_array_length(p_sets) > 500 then
    raise exception 'too many sets' using errcode = '22023';
  end if;

  select s.client_id, s.performed_on into cid, performed from public.workout_sessions s where s.id = p_session_id;
  if cid is null then
    raise exception 'session not found' using errcode = '42501';
  end if;

  update public.workout_sessions
  set notes = coalesce(p_notes, ''), completed_at = coalesce(completed_at, now())
  where id = p_session_id and app.is_client_self(client_id);
  if not found then
    raise exception 'session not found' using errcode = '42501';
  end if;

  delete from public.workout_sets where session_id = p_session_id;
  insert into public.workout_sets (session_id, client_id, exercise_id, program_exercise_id, position, set_number, reps, weight_kg, rpe, is_warmup, set_type, duration_seconds, distance_m, note)
  select
    p_session_id, cid, (x ->> 'exercise_id')::uuid, pe.id,
    (x ->> 'position')::int, (x ->> 'set_number')::int,
    nullif(x ->> 'reps', '')::int, nullif(x ->> 'weight_kg', '')::numeric, nullif(x ->> 'rpe', '')::numeric,
    -- a set is a warm-up if either field says so, and the two always agree afterwards
    (coalesce((x ->> 'is_warmup')::boolean, false) or coalesce(x ->> 'set_type', '') = 'warmup'),
    case when coalesce((x ->> 'is_warmup')::boolean, false) then 'warmup' else coalesce(nullif(x ->> 'set_type', ''), 'normal') end,
    nullif(x ->> 'duration_seconds', '')::int, nullif(x ->> 'distance_m', '')::numeric,
    coalesce(x ->> 'note', '')
  from jsonb_array_elements(p_sets) x
  -- a program exercise the coach has since removed simply becomes an unlinked set
  left join public.program_exercises pe on pe.id = nullif(x ->> 'program_exercise_id', '')::uuid;

  delete from public.personal_records where session_id = p_session_id;
  insert into public.personal_records (client_id, session_id, exercise_id, type, value, previous_value, is_baseline, achieved_on)
  select cid, p_session_id, (x ->> 'exercise_id')::uuid, (x ->> 'type')::public.pr_type,
         (x ->> 'value')::numeric, nullif(x ->> 'previous_value', '')::numeric, coalesce((x ->> 'is_baseline')::boolean, false), performed
  from jsonb_array_elements(coalesce(p_prs, '[]'::jsonb)) x;
end
$$;
