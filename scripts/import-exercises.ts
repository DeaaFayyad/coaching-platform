/**
 * Imports the open exercise library (yuhonas/free-exercise-db, Unlicense, 876 exercises) into the database in DATABASE_URL.
 *
 *   npm run import:exercises                  text only: names, muscles, equipment, level, steps. Safe to run again.
 *   npm run import:exercises -- --dry-run     say what it would do, write nothing
 *   npm run import:exercises -- --file path   read a local copy of exercises.json instead of downloading it
 *   npm run import:exercises -- --images      ALSO copy the pictures into your own storage (read docs/exercise-data.md first)
 *
 * Idempotent: every write is an upsert or fills only what is empty. It never changes a built-in exercise's id, name, muscle
 * group, equipment or type, so programs, sessions and records keep working, and it never touches a coach's own exercises.
 * The dataset is read at a pinned commit, so what is imported is exactly what was reviewed.
 *
 * Pictures are NOT imported unless you ask. The repository's licence is a blanket public-domain dedication but says nothing
 * about where the pictures came from, so we left them out until that is confirmed (docs/exercise-data.md).
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { DATASET_REF, DATASET_URL, IMAGE_URL, SOURCE, planImport, type DatasetExercise, type ExistingExercise } from "../src/lib/exercises/import";
import { applyImportPlan } from "../src/lib/exercises/import-sql";

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);

async function loadDataset(): Promise<DatasetExercise[]> {
  const file = value("file");
  const text = file ? readFileSync(file, "utf8") : await (async () => {
    const res = await fetch(DATASET_URL(value("ref") ?? DATASET_REF));
    if (!res.ok) throw new Error(`Could not download the dataset (${res.status}). Download dist/exercises.json yourself and use --file.`);
    return res.text();
  })();
  const data = JSON.parse(text) as DatasetExercise[];
  if (!Array.isArray(data) || data.length < 100 || !data.every((d) => typeof d.id === "string" && typeof d.name === "string")) throw new Error("That does not look like the exercise dataset (expected a list of exercises with id and name).");
  return data;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Add it to .env.local (the same one `npm run db:migrate` uses).");
    process.exit(1);
  }
  const dataset = await loadDataset();
  console.log(`Read ${dataset.length} exercises${value("file") ? ` from ${value("file")}` : ` from the pinned dataset commit ${value("ref") ?? DATASET_REF}`}.`);

  const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
  const client = new pg.Client({ connectionString: url, ssl: local ? undefined : { rejectUnauthorized: false } });
  await client.connect();
  try {
    const { rows: existing } = await client.query<ExistingExercise>("select id, name, owner_coach_id, source from public.exercises where owner_coach_id is null");
    const plan = planImport(dataset, existing);
    const builtIns = existing.filter((e) => e.source === "builtin").length;
    console.log(
      `Plan: ${plan.create.length} new, ${plan.refresh.length} already imported (details refreshed), ${plan.enrich.length} of the ${builtIns} built-ins gain steps and details, ${plan.aliasOnly.length} more gain everyday names, ${plan.skipped.length} skipped.`,
    );
    for (const s of plan.skipped) console.log(`  skipped ${s.name}: ${s.reason}`);
    if (flag("dry-run")) {
      console.log("Dry run: nothing was written.");
      return;
    }

    await client.query("begin");
    try {
      const counts = await applyImportPlan((sql, params) => client.query(sql, params as unknown[]), plan);
      await client.query("commit");
      console.log(`Done: ${counts.created} added, ${counts.refreshed} refreshed, ${counts.enriched} built-ins enriched, ${counts.aliased} given alternative names, ${counts.mapped} linked.`);
    } catch (e) {
      await client.query("rollback");
      throw e;
    }

    if (flag("images")) await copyImages(client, dataset, plan.map);
    else console.log("Text only. Pictures were not imported (see docs/exercise-data.md; add --images once you are happy with their provenance).");
  } finally {
    await client.end();
  }
}

/**
 * Copies each exercise's pictures into the `exercise-images` bucket (our own storage, never hotlinked) and records their paths. The
 * first picture of an exercise is its start position and the second its end position. A few downloads run at once, and an exercise
 * that already has pictures is left alone, so a run that was interrupted simply carries on.
 */
async function copyImages(client: pg.Client, dataset: DatasetExercise[], map: { externalId: string; exerciseId: string }[]) {
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supaUrl || !key) throw new Error("--images needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  const storage = createClient(supaUrl, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage.from("exercise-images");
  const byExternal = new Map(map.map((m) => [m.externalId, m.exerciseId]));
  const { rows: have } = await client.query<{ id: string }>("select id from public.exercises where cardinality(images) > 0");
  const done = new Set(have.map((r) => r.id));
  const todo = dataset.filter((d) => {
    const id = byExternal.get(d.id);
    return id && !done.has(id) && d.images.length > 0;
  });
  console.log(`Copying pictures for ${todo.length} exercises (${have.length} already have them)...`);
  let copied = 0;
  let failed = 0;
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const d = todo[next++];
      const exerciseId = byExternal.get(d.id) as string;
      const paths: string[] = [];
      for (const [i, image] of d.images.slice(0, 6).entries()) {
        try {
          const res = await fetch(IMAGE_URL(image, value("ref") ?? DATASET_REF));
          if (!res.ok) continue;
          const ext = /\.png$/i.test(image) ? "png" : /\.webp$/i.test(image) ? "webp" : "jpg";
          const path = `${exerciseId}/${i}.${ext}`;
          const { error } = await storage.upload(path, Buffer.from(await res.arrayBuffer()), { contentType: ext === "jpg" ? "image/jpeg" : `image/${ext}`, upsert: true });
          if (!error) paths.push(path);
        } catch {
          failed++;
        }
      }
      if (paths.length > 0) {
        await client.query("update public.exercises set images = $2 where id = $1", [exerciseId, paths]);
        copied++;
        if (copied % 50 === 0) console.log(`  ${copied} of ${todo.length}...`);
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(`Copied pictures for ${copied} exercises into the exercise-images bucket (${SOURCE})${failed ? `; ${failed} downloads failed, run again to fill them in` : ""}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
