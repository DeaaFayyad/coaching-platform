-- Named portions (D-110). Additive only: no existing column, row or policy changes meaning.
--
--  * `foods.portions` lists household measures for a custom food ("scoop" = 30 g). The food keeps its gram/mL basis;
--    a portion only changes how an amount is entered and shown.
--  * A diary entry measured in a portion remembers which and how many, next to the quantity in grams/mL, so the diary
--    can say "2 × scoop (60 g)". Both columns are set together or not at all.
--  * Changing an entry's amount without saying how it is measured clears the portion, so "2 scoops" can never sit
--    beside a quantity that is no longer 60 g.

alter table public.foods
  add column portions jsonb not null default '[]'::jsonb
    check (jsonb_typeof(portions) = 'array' and jsonb_array_length(portions) <= 12 and pg_column_size(portions) < 4000);

alter table public.food_log_entries
  add column portion_label text check (portion_label is null or char_length(portion_label) between 1 and 40),
  add column portion_count numeric(8, 2) check (portion_count is null or (portion_count > 0 and portion_count <= 1000)),
  add constraint food_log_entries_portion_pair check ((portion_label is null) = (portion_count is null));

create or replace function app.food_log_entries_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_service() then
    return new;
  end if;
  if (new.quantity, new.unit) is distinct from (old.quantity, old.unit)
     and (new.portion_label, new.portion_count) is not distinct from (old.portion_label, old.portion_count) then
    new.portion_label := null;
    new.portion_count := null;
  end if;
  if app.my_role() = 'coach' then
    if new.log_date is distinct from old.log_date then
      raise exception 'column "log_date" cannot be modified' using errcode = '42501';
    end if;
    if (new.name, new.quantity, new.unit, new.meal, new.kcal, new.protein_g, new.carbs_g, new.fat_g, new.fibre_g, new.sugar_g, new.sodium_mg)
       is distinct from
       (old.name, old.quantity, old.unit, old.meal, old.kcal, old.protein_g, old.carbs_g, old.fat_g, old.fibre_g, old.sugar_g, old.sodium_mg) then
      new.coach_edited := true;
      new.edited_by := (select auth.uid());
      new.original_values := coalesce(old.original_values, jsonb_build_object(
        'name', old.name, 'quantity', old.quantity, 'unit', old.unit, 'meal', old.meal, 'kcal', old.kcal,
        'protein_g', old.protein_g, 'carbs_g', old.carbs_g, 'fat_g', old.fat_g
      ));
    end if;
  else
    if (new.flagged, new.flag_reason, new.coach_edited, new.edited_by, new.original_values)
       is distinct from
       (old.flagged, old.flag_reason, old.coach_edited, old.edited_by, old.original_values) then
      raise exception 'review fields can only be changed by your coach' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;
