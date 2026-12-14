-- Public demo only (DEMO_MODE=1, docs/deploy-demo.md): rate-limit counters shared by every server instance.
-- Additive. Unused, and harmless, everywhere else. SERVER ONLY: row level security on, no policies, no grants.
create table public.demo_rate_limits (
  bucket text not null check (char_length(bucket) between 1 and 100),
  window_start timestamptz not null,
  hits int not null default 1 check (hits > 0),
  primary key (bucket, window_start)
);
alter table public.demo_rate_limits enable row level security;
revoke all on public.demo_rate_limits from anon, authenticated;

-- Counts one more use of `p_bucket` in the current window and says whether it is still within `p_max`.
create function public.take_demo_rate_limit(p_bucket text, p_max int, p_window_seconds int) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_hits int;
begin
  if p_max < 1 or p_window_seconds < 1 then
    return false;
  end if;
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  delete from public.demo_rate_limits where window_start < now() - interval '2 days';
  insert into public.demo_rate_limits as r (bucket, window_start) values (p_bucket, v_window)
    on conflict (bucket, window_start) do update set hits = r.hits + 1
    returning r.hits into v_hits;
  return v_hits <= p_max;
end
$$;
revoke all on function public.take_demo_rate_limit(text, int, int) from public, anon, authenticated;
grant execute on function public.take_demo_rate_limit(text, int, int) to service_role;
