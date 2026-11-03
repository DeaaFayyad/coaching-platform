-- Common lifts rank first in search (fixes round 1, item 8). Additive.
--  * exercises.popular: set by the import for the hand-checked common lifts (src/lib/exercises/curation.ts), and here for every built-in.
--    Only the service role changes it: a coach cannot flag their own custom exercise as popular (the immutable trigger).
alter table public.exercises add column popular boolean not null default false;
update public.exercises set popular = true where source = 'builtin' and owner_coach_id is null;
create index exercises_popular_idx on public.exercises (popular) where popular;

drop trigger exercises_immutable on public.exercises;
create trigger exercises_immutable before update on public.exercises
  for each row execute function app.immutable_columns('id', 'owner_coach_id', 'popular');
