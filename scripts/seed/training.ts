/**
 * Phase 2 demo data: two program templates, one assigned program per client, and about six weeks of
 * workout history shaped by each client's archetype (consistent, steady, new, plateau, slipping).
 * Deterministic (seeded PRNG), and PRs are computed with the app's own detectPrs() so seeded data
 * behaves exactly like real data.
 */
import { createHash } from "node:crypto";
import type { TablesInsert } from "../../src/lib/db/types";
import { addDays, daysBetween, localDate, weekStart, weekdayMon0 } from "../../src/lib/format/au";
import { detectPrs, type LoggedSet, type PriorBests } from "../../src/lib/training/pr";
import type { Archetype, IdentityResult } from "./identity";
import { bulkInsert } from "./db";
import { rng, type SeedContext } from "./types";

const TZ = "Australia/Sydney";

/** Deterministic uuid from its parts, so reseeding produces identical ids (and is idempotent). */
export function stableId(...parts: (string | number)[]): string {
  const h = createHash("sha1").update(parts.join("|")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

interface TemplateExercise {
  name: string;
  sets: number;
  reps: string;
  /** Reference working load (kg) for an "average" trained person; scaled per client. 0 = bodyweight. */
  ref: number;
  rest: number;
}
interface TemplateDay {
  name: string;
  exercises: TemplateExercise[];
}
interface TemplateDef {
  name: string;
  description: string;
  weeks: number;
  weekdays: number[];
  days: TemplateDay[];
}

const RPE_BY_WEEK = [7, 7.5, 8, 8.5, 9, 7, 8, 8.5];

const UPPER_LOWER: TemplateDef = {
  name: "4-Day Upper/Lower Hypertrophy",
  description: "Four sessions a week. Add reps first, then load. Leave one or two reps in reserve until the last two weeks.",
  weeks: 8,
  weekdays: [0, 1, 3, 4],
  days: [
    {
      name: "Upper A",
      exercises: [
        { name: "Barbell Bench Press", sets: 4, reps: "6-8", ref: 60, rest: 150 },
        { name: "Barbell Row", sets: 4, reps: "8-10", ref: 55, rest: 120 },
        { name: "Barbell Overhead Press", sets: 3, reps: "8-10", ref: 37.5, rest: 120 },
        { name: "Lat Pulldown", sets: 3, reps: "10-12", ref: 50, rest: 90 },
        { name: "Dumbbell Curl", sets: 3, reps: "10-12", ref: 14, rest: 75 },
        { name: "Triceps Pushdown", sets: 3, reps: "10-12", ref: 25, rest: 75 },
      ],
    },
    {
      name: "Lower A",
      exercises: [
        { name: "Barbell Back Squat", sets: 4, reps: "6-8", ref: 80, rest: 180 },
        { name: "Romanian Deadlift", sets: 3, reps: "8-10", ref: 80, rest: 150 },
        { name: "Leg Press", sets: 3, reps: "10-12", ref: 140, rest: 120 },
        { name: "Lying Leg Curl", sets: 3, reps: "10-12", ref: 35, rest: 90 },
        { name: "Standing Calf Raise", sets: 4, reps: "12-15", ref: 60, rest: 60 },
        { name: "Hanging Leg Raise", sets: 3, reps: "10-12", ref: 0, rest: 60 },
      ],
    },
    {
      name: "Upper B",
      exercises: [
        { name: "Incline Dumbbell Press", sets: 4, reps: "8-10", ref: 22, rest: 120 },
        { name: "Seated Cable Row", sets: 4, reps: "10-12", ref: 50, rest: 90 },
        { name: "Dumbbell Lateral Raise", sets: 3, reps: "12-15", ref: 8, rest: 60 },
        { name: "Pull-Up", sets: 3, reps: "6-10", ref: 0, rest: 120 },
        { name: "Hammer Curl", sets: 3, reps: "10-12", ref: 14, rest: 75 },
        { name: "Skull Crusher", sets: 3, reps: "10-12", ref: 25, rest: 75 },
      ],
    },
    {
      name: "Lower B",
      exercises: [
        { name: "Conventional Deadlift", sets: 3, reps: "5", ref: 100, rest: 180 },
        { name: "Bulgarian Split Squat", sets: 3, reps: "8-10", ref: 18, rest: 120 },
        { name: "Barbell Hip Thrust", sets: 3, reps: "8-10", ref: 80, rest: 120 },
        { name: "Seated Leg Curl", sets: 3, reps: "10-12", ref: 35, rest: 90 },
        { name: "Seated Calf Raise", sets: 4, reps: "12-15", ref: 40, rest: 60 },
        { name: "Cable Crunch", sets: 3, reps: "12-15", ref: 35, rest: 60 },
      ],
    },
  ],
};

const FULL_BODY: TemplateDef = {
  name: "3-Day Full Body Strength",
  description: "Three full-body sessions a week. Build up to a hard set of 5 to 8 on the main lifts.",
  weeks: 8,
  weekdays: [0, 2, 4],
  days: [
    {
      name: "Full Body A",
      exercises: [
        { name: "Barbell Back Squat", sets: 3, reps: "6-8", ref: 80, rest: 180 },
        { name: "Barbell Bench Press", sets: 3, reps: "6-8", ref: 60, rest: 150 },
        { name: "Barbell Row", sets: 3, reps: "8-10", ref: 55, rest: 120 },
        { name: "Dumbbell Lateral Raise", sets: 2, reps: "12-15", ref: 8, rest: 60 },
      ],
    },
    {
      name: "Full Body B",
      exercises: [
        { name: "Conventional Deadlift", sets: 3, reps: "5", ref: 100, rest: 180 },
        { name: "Barbell Overhead Press", sets: 3, reps: "8-10", ref: 37.5, rest: 120 },
        { name: "Lat Pulldown", sets: 3, reps: "10-12", ref: 50, rest: 90 },
        { name: "Walking Lunge", sets: 3, reps: "10", ref: 16, rest: 90 },
        { name: "Dumbbell Curl", sets: 2, reps: "10-12", ref: 14, rest: 75 },
      ],
    },
    {
      name: "Full Body C",
      exercises: [
        { name: "Goblet Squat", sets: 3, reps: "10-12", ref: 24, rest: 90 },
        { name: "Incline Dumbbell Press", sets: 3, reps: "8-10", ref: 22, rest: 120 },
        { name: "Seated Cable Row", sets: 3, reps: "10-12", ref: 50, rest: 90 },
        { name: "Romanian Deadlift", sets: 3, reps: "8-10", ref: 80, rest: 120 },
        { name: "Triceps Pushdown", sets: 2, reps: "10-12", ref: 25, rest: 75 },
      ],
    },
  ],
};

interface ClientPlan {
  template: TemplateDef;
  /** Strength relative to the reference loads. */
  factor: number;
  /** Weekly load gain while attending. */
  gain: number;
}

/** Scheduled training weekdays (0 = Monday) for a demo client's program; nutrition targets key off these. */
export const weekdaysFor = (slug: string): number[] => PLAN[slug]?.template.weekdays ?? [];

const PLAN: Record<string, ClientPlan> = {
  mia: { template: UPPER_LOWER, factor: 0.55, gain: 0.02 },
  liam: { template: UPPER_LOWER, factor: 1.3, gain: 0.02 },
  priya: { template: FULL_BODY, factor: 0.5, gain: 0.012 },
  jack: { template: FULL_BODY, factor: 0.9, gain: 0.012 },
  chloe: { template: FULL_BODY, factor: 0.35, gain: 0.03 },
  ben: { template: UPPER_LOWER, factor: 1.1, gain: 0 },
  olivia: { template: FULL_BODY, factor: 0.5, gain: 0.01 },
  noah: { template: UPPER_LOWER, factor: 0.9, gain: 0.01 },
};

/** Chance of doing a scheduled session, by archetype and how many program weeks ago it was. */
function attendance(archetype: Archetype, slug: string, weeksAgo: number): number {
  switch (archetype) {
    case "consistent":
      return 0.96;
    case "steady":
      return 0.85;
    case "new":
      return 0.9;
    case "plateau":
      return 0.9;
    case "slipping": {
      // Olivia fades over the last three weeks; Noah drops a little later but harder.
      const olivia = [0.0, 0.2, 0.45, 0.7, 0.9, 0.9];
      const noah = [0.0, 0.15, 0.5, 0.8, 0.9, 0.9];
      const table = slug === "olivia" ? olivia : noah;
      return table[Math.min(weeksAgo, table.length - 1)];
    }
  }
}

const NOTES: Record<string, string[]> = {
  jack: ["Left knee felt tight on lunges, dropped the load.", "Legs heavy after Sunday's long run.", "Good session, no knee trouble."],
  olivia: ["Rushed today, skipped the accessories.", "Really tired after work but got it done."],
  noah: ["Not sleeping well, kept it short.", "Felt flat."],
  default: ["Felt strong today.", "Good session.", "Smashed it.", "Slow start but finished well.", ""],
};

/**
 * Load for a lift in a given program week. Real lifters hold a weight for weeks and then step up, lift by lift, and some
 * lifts don't move at all for a while. Here each lift gets its own week to step up (a third never do within the six
 * weeks), so personal records are occasional instead of landing on every lift in every session.
 */
function progressedLoad(ref: number, factor: number, gain: number, week: number, liftKey: string): number {
  const base = ref * factor;
  if (gain <= 0) return base;
  const h = parseInt(createHash("sha1").update(liftKey).digest("hex").slice(0, 6), 16);
  if (h % 3 === 0) return base; // a lift that stays put
  const stepWeek = 1 + ((h >> 4) % 6);
  return week >= stepWeek ? base * (1 + gain * 5) : base;
}

const roundLoad = (kg: number) => (kg >= 20 ? Math.round(kg / 2.5) * 2.5 : Math.max(1, Math.round(kg)));
const topOfRange = (reps: string) => {
  const nums = reps.match(/\d+/g)?.map(Number) ?? [8];
  return nums[nums.length - 1];
};

export interface TrainingInput {
  coachId: string;
  today: string;
  clients: IdentityResult["clients"];
  library: { id: string; name: string; equipment: string }[];
}

export interface TreeRows {
  weeks: TablesInsert<"program_weeks">[];
  days: TablesInsert<"program_days">[];
  exercises: TablesInsert<"program_exercises">[];
  ids: TreeIds;
}

export interface ClientTrainingRows {
  slug: string;
  clientId: string;
  program: TablesInsert<"programs">;
  tree: TreeRows;
  sessions: TablesInsert<"workout_sessions">[];
  sets: TablesInsert<"workout_sets">[];
  records: TablesInsert<"personal_records">[];
}

export interface TrainingData {
  templates: { program: TablesInsert<"programs">; tree: TreeRows }[];
  clients: ClientTrainingRows[];
}

/** Pure: everything the seed will write, with no database access. Unit-tested against the real schema. */
export function buildTrainingData(input: TrainingInput): TrainingData {
  const { coachId, today } = input;
  const byName = new Map(input.library.map((e) => [e.name, e]));
  const lookup = (name: string) => {
    const e = byName.get(name);
    if (!e) throw new Error(`Seed: exercise "${name}" is not in the library (did the exercise_library migration run?)`);
    return e;
  };
  const bodyweight = (id: string) => input.library.find((e) => e.id === id)?.equipment === "bodyweight";

  const templates = [UPPER_LOWER, FULL_BODY].map((t) => {
    const id = stableId("template", coachId, t.name);
    return {
      def: t,
      program: { id, coach_id: coachId, is_template: true, name: t.name, description: t.description, schedule_weekdays: t.weekdays } satisfies TablesInsert<"programs">,
      tree: buildTree(id, t, lookup),
    };
  });
  const templateId = new Map(templates.map((t) => [t.def, t.program.id as string]));

  const clients: ClientTrainingRows[] = [];
  for (const [slug, info] of Object.entries(input.clients)) {
    const plan = PLAN[slug];
    if (!plan) continue;
    const rand = rng([...slug].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));

    const isNew = info.archetype === "new";
    const startDate = isNew ? weekStart(addDays(today, -7)) : addDays(weekStart(today), -35); // always a Monday
    const programId = stableId("program", info.clientId);
    const program = {
      id: programId,
      coach_id: coachId,
      client_id: info.clientId,
      is_template: false,
      name: plan.template.name,
      description: plan.template.description,
      start_date: startDate,
      schedule_weekdays: plan.template.weekdays,
      status: "active",
      source_program_id: templateId.get(plan.template),
    } satisfies TablesInsert<"programs">;
    const tree = buildTree(programId, plan.template, lookup);
    const currentWeek = Math.floor(daysBetween(startDate, today) / 7);

    const planned: { date: string; dayIndex: number; week: number }[] = [];
    for (let w = 0; w <= currentWeek; w++) {
      plan.template.days.forEach((_, di) => {
        const date = addDays(startDate, w * 7 + plan.template.weekdays[di] - weekdayMon0(startDate));
        if (date >= today) return; // today and the future aren't done yet
        if (rand() <= attendance(info.archetype, slug, currentWeek - w)) planned.push({ date, dayIndex: di, week: w });
      });
    }
    planned.sort((a, b) => a.date.localeCompare(b.date));

    const sessions: TablesInsert<"workout_sessions">[] = [];
    const sets: TablesInsert<"workout_sets">[] = [];
    const logged: { sessionId: string; date: string; sets: LoggedSet[] }[] = [];

    for (const p of planned) {
      const day = plan.template.days[p.dayIndex];
      const sessionId = stableId("session", info.clientId, p.date, p.dayIndex);
      const notePool = NOTES[slug] ?? NOTES.default;
      sessions.push({
        id: sessionId,
        client_id: info.clientId,
        program_id: programId,
        program_day_id: tree.ids.dayIds[p.week]?.[p.dayIndex] ?? null,
        title: day.name,
        performed_on: p.date,
        started_at: `${p.date}T00:30:00Z`,
        completed_at: `${p.date}T01:25:00Z`,
        notes: rand() < 0.3 ? notePool[Math.floor(rand() * notePool.length)] : "",
      });

      const sessionSets: LoggedSet[] = [];
      day.exercises.forEach((ex, ei) => {
        const exercise = lookup(ex.name);
        const peId = tree.ids.exerciseIds[p.week]?.[p.dayIndex]?.[ei] ?? null;
        const isBw = ex.ref === 0;
        const base = progressedLoad(ex.ref, plan.factor, plan.gain, p.week, `${slug}|${ex.name}`);
        // Now and then a lighter day (never a heavier one, which would be a surprise record).
        const load = isBw ? 0 : Math.max(1, roundLoad(base) - (rand() < 0.12 ? (base >= 20 ? 2.5 : 1) : 0));
        const rpeBase = RPE_BY_WEEK[p.week % RPE_BY_WEEK.length];
        const top = topOfRange(ex.reps);
        let setNumber = 1;

        // A warm-up ramp on the first lift of the day.
        if (ei === 0 && !isBw && load >= 30) {
          sets.push({ session_id: sessionId, client_id: info.clientId, exercise_id: exercise.id, program_exercise_id: peId, position: ei, set_number: setNumber++, reps: 8, weight_kg: roundLoad(load * 0.5), rpe: null, is_warmup: true });
          sessionSets.push({ exerciseId: exercise.id, weightKg: roundLoad(load * 0.5), reps: 8, isWarmup: true });
        }
        for (let s = 0; s < ex.sets; s++) {
          // Mostly the top of the rep range, with the odd set a rep short and the last set a rep short. Wider noise would
          // make the second visit to every lift beat the first.
          const reps = Math.max(1, top - (rand() < 0.25 ? 1 : 0) - (s === ex.sets - 1 ? 1 : 0) - (isBw ? Math.floor(rand() * 2) : 0));
          const rpe = Math.min(10, Math.round((rpeBase + (s / Math.max(1, ex.sets - 1)) * 1 + (rand() - 0.5)) * 2) / 2);
          sets.push({
            session_id: sessionId,
            client_id: info.clientId,
            exercise_id: exercise.id,
            program_exercise_id: peId,
            position: ei,
            set_number: setNumber++,
            reps,
            weight_kg: isBw ? null : load,
            rpe: Math.max(6, rpe),
            is_warmup: false,
          });
          sessionSets.push({ exerciseId: exercise.id, weightKg: isBw ? null : load, reps, isWarmup: false });
        }
      });
      logged.push({ sessionId, date: p.date, sets: sessionSets });
    }

    // PR ledger, in chronological order, using the app's own detection logic.
    const prior: PriorBests = {};
    const records: TablesInsert<"personal_records">[] = [];
    for (const session of logged) {
      const prs = detectPrs(session.sets, prior, bodyweight);
      for (const pr of prs) {
        records.push({
          client_id: info.clientId,
          session_id: session.sessionId,
          exercise_id: pr.exerciseId,
          type: pr.type,
          value: pr.value,
          previous_value: pr.previousValue,
          is_baseline: pr.isBaseline,
          achieved_on: session.date,
        });
      }
      // Everything detected (baselines included) is the new best for next time.
      for (const pr of prs) (prior[pr.exerciseId] ??= {})[pr.type] = pr.value;
    }

    clients.push({ slug, clientId: info.clientId, program, tree, sessions, sets, records });
  }

  return { templates: templates.map((t) => ({ program: t.program, tree: t.tree })), clients };
}

export async function seedTraining(ctx: SeedContext, identity: IdentityResult): Promise<void> {
  const { admin } = ctx;
  const today = localDate(new Date(), TZ);

  const { data: library, error: libError } = await admin.from("exercises").select("id, name, equipment").is("owner_coach_id", null);
  if (libError) throw libError;

  // One custom exercise so the coach's own library isn't empty.
  const customName = "Tempo Push-Up (3-1-1)";
  const { data: existingCustom, error: customFindError } = await admin.from("exercises").select("id").eq("owner_coach_id", identity.coachId).eq("name", customName).maybeSingle();
  if (customFindError) throw customFindError;
  if (!existingCustom) {
    const { error } = await admin.from("exercises").insert({
      owner_coach_id: identity.coachId,
      name: customName,
      muscle_group: "chest",
      equipment: "bodyweight",
      instructions: "Three seconds down, one second pause on the floor, one second up. Keep your ribs down.",
    });
    if (error) throw error;
  }

  const data = buildTrainingData({ coachId: identity.coachId, today, clients: identity.clients, library });

  // Copies made while trying the app out ("... (copy)") are clutter in a demo, so a reseed clears them.
  const strays = await admin.from("programs").delete().eq("coach_id", identity.coachId).eq("is_template", true).like("name", "% (copy)");
  if (strays.error) throw strays.error;

  // Rerunning the seed regenerates training from scratch (cascades clear the old trees, sessions and PRs).
  for (const c of data.clients) {
    const a = await admin.from("workout_sessions").delete().eq("client_id", c.clientId);
    if (a.error) throw a.error;
    const b = await admin.from("programs").delete().eq("client_id", c.clientId);
    if (b.error) throw b.error;
  }
  for (const t of data.templates) {
    const { error } = await admin.from("programs").delete().eq("id", t.program.id as string);
    if (error) throw error;
  }

  const writeTree = async (programRow: TablesInsert<"programs">, tree: TreeRows) => {
    await bulkInsert(admin, "programs", [programRow]);
    await bulkInsert(admin, "program_weeks", tree.weeks);
    await bulkInsert(admin, "program_days", tree.days);
    await bulkInsert(admin, "program_exercises", tree.exercises);
  };

  for (const t of data.templates) await writeTree(t.program, t.tree);
  for (const c of data.clients) {
    await writeTree(c.program, c.tree);
    await bulkInsert(admin, "workout_sessions", c.sessions);
    await bulkInsert(admin, "workout_sets", c.sets);
    await bulkInsert(admin, "personal_records", c.records);
    console.log(`    ${c.slug}: ${c.sessions.length} sessions, ${c.records.filter((r) => !r.is_baseline).length} PRs`);
  }
}

interface TreeIds {
  /** [week][day] -> program_days.id */
  dayIds: string[][];
  /** [week][day][exercise] -> program_exercises.id */
  exerciseIds: string[][][];
}

/** Weeks, days and exercises for one program, with deterministic ids. */
function buildTree(programId: string, t: TemplateDef, lookup: (name: string) => { id: string }): TreeRows {
  const weeks: TablesInsert<"program_weeks">[] = [];
  const days: TablesInsert<"program_days">[] = [];
  const exercises: TablesInsert<"program_exercises">[] = [];
  const ids: TreeIds = { dayIds: [], exerciseIds: [] };

  for (let w = 0; w < t.weeks; w++) {
    const weekId = stableId("week", programId, w);
    weeks.push({ id: weekId, program_id: programId, position: w, name: w === 5 ? "Deload" : null });
    ids.dayIds.push([]);
    ids.exerciseIds.push([]);
    t.days.forEach((d, di) => {
      const dayId = stableId("day", programId, w, di);
      days.push({ id: dayId, program_id: programId, week_id: weekId, position: di, name: d.name, notes: "" });
      ids.dayIds[w].push(dayId);
      ids.exerciseIds[w].push([]);
      d.exercises.forEach((e, ei) => {
        const peId = stableId("pe", programId, w, di, ei);
        exercises.push({
          id: peId,
          program_id: programId,
          day_id: dayId,
          position: ei,
          exercise_id: lookup(e.name).id,
          sets: e.sets,
          reps: e.reps,
          target_load_kg: null,
          target_rpe: RPE_BY_WEEK[w % RPE_BY_WEEK.length],
          rest_seconds: e.rest,
          notes: "",
        });
        ids.exerciseIds[w][di].push(peId);
      });
    });
  }
  return { weeks, days, exercises, ids };
}
