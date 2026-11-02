-- When did each client last use the app, and on how many days? (D-142, for the risk score.)
--
-- Counts days with at least one event the CLIENT caused (opening the app, viewing their progress, a shared quick log, a check-in,
-- a recap share), not what the coach did about them. It reads analytics_events as whoever calls it (SECURITY INVOKER), so a
-- coach gets only their own clients and anyone else gets nothing: no new access is created. A private quick log or note records
-- no event at all, so it cannot appear here. Returns jsonb because the type generator can't describe a set-returning function.
create function public.client_activity(p_client_ids uuid[], p_from date, p_tz text default 'Australia/Sydney') returns jsonb
language sql stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('client_id', t.client_id, 'last_active_on', t.last_active_on, 'active_days', t.active_days) order by t.client_id), '[]'::jsonb)
  from (
    select e.client_id,
           max((e.created_at at time zone p_tz)::date) as last_active_on,
           count(distinct (e.created_at at time zone p_tz)::date)::integer as active_days
    from public.analytics_events e
    where e.client_id = any(p_client_ids)
      and e.created_at >= (p_from::timestamp at time zone p_tz)
      and e.name not in ('coach_congrats_sent', 'recap_generated', 'recap_released')
    group by e.client_id
  ) t
$$;

revoke execute on function public.client_activity(uuid[], date, text) from public, anon;
grant execute on function public.client_activity(uuid[], date, text) to authenticated, service_role;
