-- Training aggregates for the Progress Hub (D-123). Additive only.
--
-- A client's history is thousands of set rows, and the API returns at most 1,000 rows a response, so the hub asks the
-- database to add it up: one JSON value with each finished session's volume and, for each exercise on each day, the best
-- estimated 1RM (Epley, 1-12 reps, the same formula as lib/training/pr.ts) and the heaviest weight.
-- SECURITY INVOKER: row level security applies, so a coach gets their own client's numbers and nobody else's.
create function public.hub_training(p_client_id uuid, p_since date) returns jsonb
language sql stable
set search_path = ''
as $$
  with s as (
    select ws.id, ws.performed_on from public.workout_sessions ws
    where ws.client_id = p_client_id and ws.completed_at is not null and ws.performed_on >= p_since
  ),
  per_session as (
    select s.id, s.performed_on,
           coalesce(sum(case when not st.is_warmup and st.weight_kg > 0 and st.reps > 0 then st.weight_kg * st.reps end), 0) as kg,
           count(st.id) filter (where not st.is_warmup) as work_sets
    from s left join public.workout_sets st on st.session_id = s.id
    group by s.id, s.performed_on
  ),
  lifts as (
    select st.exercise_id, s.performed_on as day,
           max(case when st.reps between 1 and 12 then round(st.weight_kg * (1 + case when st.reps = 1 then 0 else st.reps / 30.0 end), 1) end) as e1rm,
           max(st.weight_kg) as top
    from public.workout_sets st join s on s.id = st.session_id
    where not st.is_warmup and st.weight_kg > 0 and st.reps >= 1
    group by st.exercise_id, s.performed_on
  )
  select jsonb_build_object(
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('date', performed_on, 'kg', round(kg), 'sets', work_sets) order by performed_on) from per_session), '[]'::jsonb),
    'lifts', coalesce((select jsonb_agg(jsonb_build_object('exercise_id', exercise_id, 'date', day, 'e1rm', e1rm, 'top', top) order by day) from lifts where e1rm is not null), '[]'::jsonb)
  )
$$;

revoke execute on function public.hub_training(uuid, date) from public, anon;
grant execute on function public.hub_training(uuid, date) to authenticated, service_role;
