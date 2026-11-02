-- Per-day food totals for several clients at once (D-115). Additive only.
--
-- Why: the dashboard and the risk scorer used to read every food entry for every client and add them up in the app. That is
-- hundreds of rows per client, and Supabase returns at most 1,000 rows per request by default, so for a real roster the
-- answer was silently cut off (a client could look as if they had stopped logging). This returns ONE json array with a
-- row per client per day, which is small however many entries there are and is not subject to that row limit.
--
-- SECURITY INVOKER: row level security applies to the caller, so a coach only ever gets totals for their own clients
-- (ids that aren't theirs simply return nothing), and a client only their own.
create function public.nutrition_day_totals(p_client_ids uuid[], p_from date, p_to date) returns jsonb
language sql stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'client_id', t.client_id, 'log_date', t.log_date, 'entry_count', t.entry_count,
    'kcal', t.kcal, 'protein_g', t.protein_g, 'carbs_g', t.carbs_g, 'fat_g', t.fat_g
  ) order by t.client_id, t.log_date), '[]'::jsonb)
  from (
    select e.client_id, e.log_date, count(*)::integer as entry_count,
           coalesce(sum(e.kcal), 0) as kcal, coalesce(sum(e.protein_g), 0) as protein_g,
           coalesce(sum(e.carbs_g), 0) as carbs_g, coalesce(sum(e.fat_g), 0) as fat_g
    from public.food_log_entries e
    where e.client_id = any(p_client_ids) and e.log_date between p_from and p_to
    group by e.client_id, e.log_date
  ) t
$$;

revoke execute on function public.nutrition_day_totals(uuid[], date, date) from public, anon;
grant execute on function public.nutrition_day_totals(uuid[], date, date) to authenticated, service_role;
