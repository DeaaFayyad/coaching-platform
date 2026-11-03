import { LICENSE, SOURCE, type ImportPlan } from "./import";

/** Anything that can run a parameterised SQL statement: `pg`'s client in the script, PGlite in the tests. */
export type Query = (sql: string, params?: unknown[]) => Promise<unknown>;

const CHUNK = 150;
const chunks = <T,>(xs: T[]): T[][] => Array.from({ length: Math.ceil(xs.length / CHUNK) }, (_, i) => xs.slice(i * CHUNK, (i + 1) * CHUNK));

const ARRAYS = (cols: string[]) => cols.map((c) => `coalesce(array(select jsonb_array_elements_text(x.${c})), '{}')`);

export interface ImportCounts {
  created: number;
  refreshed: number;
  enriched: number;
  aliased: number;
  mapped: number;
}

/**
 * Writes the plan, as the database owner (the service role). Every statement is an upsert or fills only what is empty, so the
 * whole thing can be run again and again: it never changes a built-in's id, name, muscle group, equipment or type, never
 * overwrites details already there, and never touches a coach's own exercise.
 */
export async function applyImportPlan(q: Query, plan: ImportPlan): Promise<ImportCounts> {
  const row = (c: ImportPlan["create"][number]) => ({
    id: c.id,
    external_id: c.externalId,
    aliases: c.aliases,
    ...c.fields,
    images: [] as string[],
  });

  for (const part of chunks([...plan.create, ...plan.refresh].map(row))) {
    await q(
      `insert into public.exercises (id, name, popular, muscle_group, equipment, exercise_type, source, license, external_id, aliases, level, category, "force", mechanic, primary_muscles, secondary_muscles, equipment_detail, steps, images)
       select x.id, x.name, x.popular, x.muscle_group::public.muscle_group, x.equipment::public.equipment_type, x.exercise_type::public.exercise_type, '${SOURCE}', $2, x.external_id,
              ${ARRAYS(["aliases"])[0]}, x.level, x.category, x."force", x.mechanic, ${ARRAYS(["primary_muscles", "secondary_muscles"]).join(", ")}, x.equipment_detail, ${ARRAYS(["steps", "images"]).join(", ")}
       from jsonb_to_recordset($1::jsonb) as x(id uuid, name text, popular boolean, muscle_group text, equipment text, exercise_type text, external_id text, aliases jsonb, level text, category text, "force" text, mechanic text, primary_muscles jsonb, secondary_muscles jsonb, equipment_detail text, steps jsonb, images jsonb)
       on conflict (id) do update set
         name = excluded.name, popular = excluded.popular, muscle_group = excluded.muscle_group, equipment = excluded.equipment, exercise_type = excluded.exercise_type, license = excluded.license,
         level = excluded.level, category = excluded.category, "force" = excluded."force", mechanic = excluded.mechanic, primary_muscles = excluded.primary_muscles,
         secondary_muscles = excluded.secondary_muscles, equipment_detail = excluded.equipment_detail, steps = excluded.steps
         -- images are left as they are (only the image step sets them), and a row that is already right is not written at all
       where (exercises.name, exercises.popular, exercises.muscle_group, exercises.equipment, exercises.exercise_type, exercises.license, exercises.level, exercises.category, exercises."force", exercises.mechanic, exercises.primary_muscles, exercises.secondary_muscles, exercises.equipment_detail, exercises.steps)
         is distinct from (excluded.name, excluded.popular, excluded.muscle_group, excluded.equipment, excluded.exercise_type, excluded.license, excluded.level, excluded.category, excluded."force", excluded.mechanic, excluded.primary_muscles, excluded.secondary_muscles, excluded.equipment_detail, excluded.steps)
      `,
      [JSON.stringify(part), LICENSE],
    );
  }

  for (const part of chunks(plan.enrich.map((e) => ({ id: e.id, aliases: e.aliases, ...e.details })))) {
    await q(
      `with x as (
         select * from jsonb_to_recordset($1::jsonb) as x(id uuid, aliases jsonb, level text, category text, "force" text, mechanic text, equipment_detail text, primary_muscles jsonb, secondary_muscles jsonb, steps jsonb)
       ), n as (
         select e.id,
                coalesce(e.level, x.level) as level, coalesce(e.category, x.category) as category, coalesce(e."force", x."force") as "force", coalesce(e.mechanic, x.mechanic) as mechanic,
                coalesce(e.equipment_detail, x.equipment_detail) as equipment_detail,
                case when cardinality(e.primary_muscles) = 0 then ${ARRAYS(["primary_muscles"])[0]} else e.primary_muscles end as primary_muscles,
                case when cardinality(e.secondary_muscles) = 0 then ${ARRAYS(["secondary_muscles"])[0]} else e.secondary_muscles end as secondary_muscles,
                case when cardinality(e.steps) = 0 then ${ARRAYS(["steps"])[0]} else e.steps end as steps,
                array(select a from (select distinct a from unnest(e.aliases || ${ARRAYS(["aliases"])[0]}) a) u order by a limit 20) as aliases,
                coalesce(e.license, $2) as license
         from public.exercises e join x on e.id = x.id
         where e.owner_coach_id is null and e.source = 'builtin'
       )
       update public.exercises e set level = n.level, category = n.category, "force" = n."force", mechanic = n.mechanic, equipment_detail = n.equipment_detail,
              primary_muscles = n.primary_muscles, secondary_muscles = n.secondary_muscles, steps = n.steps, aliases = n.aliases, license = n.license
       from n
       where e.id = n.id
         and (e.level, e.category, e."force", e.mechanic, e.equipment_detail, e.primary_muscles, e.secondary_muscles, e.steps, e.aliases, e.license)
             is distinct from (n.level, n.category, n."force", n.mechanic, n.equipment_detail, n.primary_muscles, n.secondary_muscles, n.steps, n.aliases, n.license)`,
      [JSON.stringify(part), LICENSE],
    );
  }

  for (const part of chunks(plan.aliasOnly.map((a) => ({ id: a.id, aliases: a.aliases })))) {
    await q(
      `with x as (select * from jsonb_to_recordset($1::jsonb) as x(id uuid, aliases jsonb)),
            n as (
              select e.id, array(select a from (select distinct a from unnest(e.aliases || ${ARRAYS(["aliases"])[0]}) a) u order by a limit 20) as aliases
              from public.exercises e join x on e.id = x.id where e.owner_coach_id is null and e.source = 'builtin'
            )
       update public.exercises e set aliases = n.aliases from n where e.id = n.id and e.aliases is distinct from n.aliases`,
      [JSON.stringify(part)],
    );
  }

  for (const part of chunks(plan.map)) {
    await q(
      `insert into public.exercise_import_map (source, external_id, exercise_id)
       select '${SOURCE}', x.external_id, x.exercise_id from jsonb_to_recordset($1::jsonb) as x(external_id text, exercise_id uuid)
       on conflict (source, external_id) do update set exercise_id = excluded.exercise_id where public.exercise_import_map.exercise_id is distinct from excluded.exercise_id`,
      [JSON.stringify(part.map((m) => ({ external_id: m.externalId, exercise_id: m.exerciseId })))],
    );
  }

  return { created: plan.create.length, refreshed: plan.refresh.length, enriched: plan.enrich.length, aliased: plan.aliasOnly.length, mapped: plan.map.length };
}
