import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildCheckInData } from "../../scripts/seed/checkins";
import { buildHonestData } from "../../scripts/seed/honest";
import { DEMO_CLIENTS } from "../../scripts/seed/identity";
import { buildNutritionData } from "../../scripts/seed/nutrition";
import { refreshDemoDates, type RefreshResult } from "../../scripts/seed/refresh";
import { buildTrainingData } from "../../scripts/seed/training";
import { addDays, weekdayMon0 } from "../../src/lib/format/au";
import { createTestDb } from "../rls/harness";
import { COACH_ID, clientId, insertRows, loadIdentity, profileId } from "./helpers";

/** Seeded on a Wednesday, refreshed 24 days (three weeks and three days) later. */
const SEEDED = "2026-11-04";
const TODAY = "2026-11-28";
const DAYS = 24;
const TRAINING = 21;
/** Early in the morning of the refresh day, so that evening things from the seed day would otherwise be in the future. */
const NOW = new Date(`${TODAY}T05:00:00+11:00`);

const REAL_USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const REAL_CLIENT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OTHER_COACH = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const OTHER_CLIENT = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const OWN_SESSION = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

let db: PGlite;
let result: RefreshResult;
let preview: RefreshResult;
let afterPreview: Snapshot;
let before: Snapshot;
let startsBefore: { id: string; d: string }[];

const q = async <T = Record<string, unknown>>(sql: string) => (await db.query<T>(sql)).rows;
const demo = DEMO_CLIENTS.map((c) => `'${clientId(c.slug)}'`).join(",");
const mine = () => clientId("mia");

type Row = { id: string; client_id: string; d: string };
interface Snapshot {
  sessions: Row[];
  checkIns: Row[];
  food: Row[];
  notMine: string;
}

/** Everything belonging to the two people who are not demo accounts, as it stands. */
async function notDemoRows(): Promise<string> {
  const out: unknown[] = [];
  for (const t of ["clients", "food_log_entries", "daily_logs", "workout_sessions", "messages", "threads", "quick_logs"]) {
    const key = t === "clients" ? "id" : "client_id";
    out.push([t, await q(`select to_jsonb(x) as row from public.${t} x where ${key} in ('${REAL_CLIENT}', '${OTHER_CLIENT}') order by 1`)]);
  }
  return JSON.stringify(out);
}

const snapshot = async (): Promise<Snapshot> => ({
  sessions: await q<Row>(`select id::text, client_id::text, performed_on::text as d from public.workout_sessions where client_id in (${demo}) order by id`),
  checkIns: await q<Row>(`select id::text, client_id::text, due_on::text as d from public.check_ins where client_id in (${demo}) order by id`),
  food: await q<Row>(`select id::text, client_id::text, log_date::text as d from public.food_log_entries where client_id in (${demo}) order by id`),
  notMine: await notDemoRows(),
});

beforeAll(async () => {
  db = await createTestDb();
  const clients = await loadIdentity(db);
  for (const c of DEMO_CLIENTS) {
    clients[c.slug].startDate = addDays(SEEDED, -c.startDaysAgo);
    await db.exec(`update public.clients set start_date = '${clients[c.slug].startDate}' where id = '${clientId(c.slug)}'`);
  }
  const input = { coachId: COACH_ID, today: SEEDED, clients };

  const library = await q<{ id: string; name: string; equipment: string }>("select id, name, equipment from public.exercises where owner_coach_id is null");
  const training = buildTrainingData({ ...input, library });
  for (const t of [...training.templates, ...training.clients]) {
    await insertRows(db, "programs", [t.program]);
    await insertRows(db, "program_weeks", t.tree.weeks);
    await insertRows(db, "program_days", t.tree.days);
    await insertRows(db, "program_exercises", t.tree.exercises);
  }
  for (const c of training.clients) {
    await insertRows(db, "workout_sessions", c.sessions);
    await insertRows(db, "workout_sets", c.sets);
    await insertRows(db, "personal_records", c.records);
  }

  const nutrition = buildNutritionData(input);
  await insertRows(db, "foods", nutrition.foods);
  await insertRows(db, "recipes", nutrition.recipes);
  await insertRows(db, "meal_plans", nutrition.plans);
  await insertRows(db, "meal_plan_days", nutrition.planDays);
  for (const c of nutrition.clients) {
    await insertRows(db, "nutrition_targets", c.targets);
    await insertRows(db, "food_log_entries", c.entries);
    await insertRows(db, "daily_logs", c.dailyLogs);
    await insertRows(db, "body_metrics", c.metrics);
    await insertRows(db, "habits", c.habits);
    await insertRows(db, "habit_logs", c.habitLogs);
  }

  const checkIns = buildCheckInData(input);
  await insertRows(db, "check_in_forms", checkIns.forms);
  await insertRows(db, "check_in_schedules", checkIns.schedules);
  await insertRows(db, "check_ins", checkIns.checkIns);
  await insertRows(db, "check_in_notes", checkIns.notes);
  await insertRows(db, "check_in_answers", checkIns.answers);
  await insertRows(db, "threads", checkIns.threads);
  await insertRows(db, "messages", checkIns.messages);
  await insertRows(db, "notifications", checkIns.notifications);
  const honest = buildHonestData(input);
  for (const t of ["hub_preferences", "hub_notes", "quick_logs", "journal_entries", "recaps", "recap_shares", "analytics_events"] as const) await insertRows(db, t, honest[t]);

  // A real seed runs on the seed day, so rows that take the database's own timestamp carry that day, not today's.
  await db.exec("set session_replication_role = replica");
  for (const { t } of await q<{ t: string }>("select table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'created_at'"))
    await db.exec(`update public.${t} set created_at = '${SEEDED}T00:00:00Z' where created_at > '${SEEDED}T13:00:00Z'`);
  await db.exec("set session_replication_role = origin");

  const lift = library[0].id;
  await db.exec(`
    -- The invited client the seed adds: its start date is the seed day.
    insert into public.clients (coach_id, full_name, email, start_date) values ('${COACH_ID}', 'Sam Rivera', 'sam.rivera.invited@example.com', '${SEEDED}');
    -- A real person invited to the demo coach, and a second coach with their own client: neither is demo.
    insert into auth.users (id, email) values ('${REAL_USER}', 'real.person@example.org');
    insert into public.profiles (id, role, full_name, email) values ('${REAL_USER}', 'client', 'Real Person', 'real.person@example.org');
    insert into public.clients (id, coach_id, profile_id, full_name, email, start_date) values ('${REAL_CLIENT}', '${COACH_ID}', '${REAL_USER}', 'Real Person', 'real.person@example.org', '2026-09-01');
    insert into auth.users (id, email) values ('${OTHER_COACH}', 'someone.else@example.org');
    insert into public.profiles (id, role, full_name, email) values ('${OTHER_COACH}', 'coach', 'Other Coach', 'someone.else@example.org');
    insert into public.coaches (id) values ('${OTHER_COACH}');
    insert into public.clients (id, coach_id, full_name, email, start_date) values ('${OTHER_CLIENT}', '${OTHER_COACH}', 'Their Client', 'their.client@example.com', '2026-09-01');
    insert into public.daily_logs (client_id, log_date) values ('${REAL_CLIENT}', '2026-10-30'), ('${OTHER_CLIENT}', '2026-10-30');
    insert into public.workout_sessions (client_id, title, performed_on) values ('${REAL_CLIENT}', 'Mine', '2026-10-30'), ('${OTHER_CLIENT}', 'Theirs', '2026-10-30');

    -- Something Mia did while someone was testing, after the seed.
    insert into public.workout_sessions (id, client_id, title, performed_on) values ('${OWN_SESSION}', '${mine()}', 'Own test', '${addDays(SEEDED, 5)}');
    delete from public.daily_logs where client_id = '${mine()}' and log_date in ('${addDays(SEEDED, 5)}', '${addDays(SEEDED, 5 - DAYS)}');
    insert into public.daily_logs (client_id, log_date, water_ml) values ('${mine()}', '${addDays(SEEDED, 5)}', 1234), ('${mine()}', '${addDays(SEEDED, 5 - DAYS)}', 999);

    insert into public.milestones (client_id, key, kind, title, achieved_on, created_at) values
      ('${mine()}', 'pr:${lift}:2026-10-26', 'pr', 'New PR', '2026-10-26', '${SEEDED}T00:00:00Z'),
      ('${mine()}', 'checkpoint:90', 'checkpoint', 'Day 90', '2026-10-20', '${SEEDED}T00:00:00Z');
    insert into public.weekly_digests (coach_id, client_id, week_start, headline, created_at) values ('${COACH_ID}', '${mine()}', '2026-11-02', 'A week', '${SEEDED}T00:00:00Z');
  `);

  await db.exec(`insert into public.journal_entries (client_id, body, visibility, created_at) values ('${mine()}', 'Written that evening', 'private', '${SEEDED}T21:58:00+11:00')`);
  startsBefore = await q<{ id: string; d: string }>(`select id::text, start_date::text as d from public.programs where client_id in (${demo}) order by id`);
  before = await snapshot();
  preview = await refreshDemoDates(db, TODAY, { dryRun: true, now: NOW });
  afterPreview = await snapshot();
  result = await refreshDemoDates(db, TODAY, { now: NOW });
}, 240_000);

afterAll(async () => {
  await db.close();
});

describe("npm run seed:refresh", () => {
  it("works out the seed day and moves by the days since, training by whole weeks", () => {
    expect(result).toMatchObject({ status: "moved", anchor: SEEDED, days: DAYS, trainingDays: TRAINING, clients: DEMO_CLIENTS.length + 1 });
  });

  it("a dry run says what would move and saves none of it", () => {
    expect(preview).toEqual(result);
    expect(afterPreview).toEqual(before);
  });

  it("leaves anyone who is not a demo account exactly as they were", async () => {
    expect(await notDemoRows()).toBe(before.notMine);
  });

  it("moves food and check-ins by exactly that many days, so the newest is now", async () => {
    const after = await snapshot();
    const was = new Map(before.food.map((r) => [r.id, r.d]));
    expect(after.food.length).toBe(before.food.length);
    for (const r of after.food) expect(r.d).toBe(addDays(was.get(r.id) as string, DAYS));
    const newest = after.food.map((r) => r.d).sort().at(-1) as string;
    expect(newest >= addDays(TODAY, -1)).toBe(true);
    expect(newest <= TODAY).toBe(true);
    const due = new Map(before.checkIns.map((r) => [r.id, r.d]));
    expect(after.checkIns.length).toBeGreaterThan(30);
    for (const r of after.checkIns) expect(r.d).toBe(addDays(due.get(r.id) as string, DAYS));
  });

  it("turns each check-in weekday with its check-ins", async () => {
    const wrong = await q(`select c.id from public.check_ins c join public.check_in_schedules s on s.id = c.schedule_id
      where c.due_on <= '${TODAY}' and (extract(isodow from c.due_on)::int - 1) <> s.weekday and c.due_on <> '${TODAY}'`);
    expect(wrong).toEqual([]);
  });

  it("keeps training on its weekdays, removes none of it, and fills the days since from the week before", async () => {
    const after = await snapshot();
    const was = new Map(before.sessions.map((r) => [r.id, r.d]));
    const moved = after.sessions.filter((r) => was.has(r.id) && r.id !== OWN_SESSION);
    expect(moved.length).toBe(before.sessions.length - 1); // all but the one done by hand
    expect(moved.length).toBeGreaterThan(50);
    for (const r of moved) {
      expect(r.d).toBe(addDays(was.get(r.id) as string, TRAINING));
      expect(weekdayMon0(r.d)).toBe(weekdayMon0(was.get(r.id) as string));
    }
    const added = after.sessions.filter((r) => !was.has(r.id));
    expect(added.length).toBeGreaterThan(0);
    for (const r of added) expect(r.d >= addDays(SEEDED, TRAINING) && r.d < TODAY).toBe(true);
    for (const r of after.sessions.filter((x) => x.id !== OWN_SESSION)) expect(r.d < TODAY).toBe(true);
    expect(newestOf(moved.concat(added)) >= addDays(TODAY, -4)).toBe(true);
    // Each repeat has its sets, sits on a program day of its own week, and is as long as a seeded workout.
    expect(await q(`select 1 from public.workout_sessions s where s.client_id in (${demo}) and s.id <> '${OWN_SESSION}' and not exists (select 1 from public.workout_sets t where t.session_id = s.id)`)).toEqual([]);
    expect(await q(`select 1 from public.workout_sessions s join public.programs p on p.id = s.program_id join public.program_days d on d.id = s.program_day_id join public.program_weeks w on w.id = d.week_id
      where s.client_id in (${demo}) and w.position <> least((s.performed_on - p.start_date) / 7, (select max(position) from public.program_weeks x where x.program_id = p.id))`)).toEqual([]);
    expect(await q(`select 1 from public.workout_sessions where client_id in (${demo}) and id <> '${OWN_SESSION}' and completed_at - started_at <> interval '55 minutes'`)).toEqual([]);
    expect(await q(`select 1 from public.personal_records p join public.workout_sessions w on w.id = p.session_id where w.client_id in (${demo}) and p.achieved_on <> w.performed_on`)).toEqual([]);
    // Programs move with their sessions, so they still start on a Monday and "week 3" is still week 3.
    const starts = await q<{ id: string; d: string }>(`select id::text, start_date::text as d from public.programs where client_id in (${demo}) order by id`);
    expect(starts.length).toBeGreaterThan(5);
    expect(starts).toEqual(startsBefore.map((p) => ({ id: p.id, d: addDays(p.d, TRAINING) })));
    expect(starts.every((p) => weekdayMon0(p.d) === 0)).toBe(true);
  });

  it("does not move what was done after the seed, and lets it win where there is one row a day", async () => {
    expect(await q(`select performed_on::text as d from public.workout_sessions where id = '${OWN_SESSION}'`)).toEqual([{ d: addDays(SEEDED, 5) }]);
    // The seeded row that would have landed on that day was dropped; the person's own stays, with its own value.
    expect(await q(`select water_ml from public.daily_logs where client_id = '${mine()}' and log_date = '${addDays(SEEDED, 5)}'`)).toEqual([{ water_ml: 1234 }]);
    expect(await q(`select 1 from public.daily_logs where client_id = '${mine()}' and water_ml = 999`)).toEqual([]);
  });

  it("moves a PR milestone's key with its date, and keeps weekly summaries on a Monday", async () => {
    const rows = await q<{ key: string; d: string }>(`select key, achieved_on::text as d from public.milestones where client_id = '${mine()}' order by kind`);
    expect(rows.map((r) => r.d)).toEqual([addDays("2026-10-20", DAYS), addDays("2026-10-26", TRAINING)]);
    expect(rows[0].key).toBe("checkpoint:90");
    expect(rows[1].key.endsWith(`:${addDays("2026-10-26", TRAINING)}`)).toBe(true);
    expect(await q("select week_start::text as d from public.weekly_digests")).toEqual([{ d: "2026-11-23" }]);
  });

  it("points each thread at its newest message and remembers it is current", async () => {
    expect(await q("select 1 from public.threads t where t.last_message_at is distinct from (select max(created_at) from public.messages m where m.thread_id = t.id) and exists (select 1 from public.messages m where m.thread_id = t.id)")).toEqual([]);
    expect(await q(`select raw_user_meta_data ->> 'demo_seeded_on' as d from auth.users where id = '${COACH_ID}'`)).toEqual([{ d: TODAY }]);
  });

  it("leaves nothing in the demo later than now", async () => {
    expect(await q(`select created_at = timestamptz '${NOW.toISOString()}' as clamped from public.journal_entries where body = 'Written that evening'`)).toEqual([{ clamped: true }]);
    for (const t of ["journal_entries", "messages", "attention_flags", "notifications", "check_ins", "quick_logs", "analytics_events"]) {
      const key = t === "notifications" ? `recipient_id = '${profileId("mia")}'` : `client_id in (${demo})`;
      expect(await q(`select 1 from public.${t} where ${key} and created_at > timestamptz '${NOW.toISOString()}'`), t).toEqual([]);
    }
  });

  it("running it again the same day changes nothing, but still pulls back a time that is later than now", async () => {
    const first = await snapshot();
    expect(await refreshDemoDates(db, TODAY, { now: NOW })).toEqual({ status: "current", anchor: TODAY, tidied: 0 });
    expect(await snapshot()).toEqual(first);
    await db.exec(`update public.journal_entries set created_at = '${TODAY}T22:00:00+11:00' where body = 'Written that evening'`);
    // Two: the time set here, and the "updated" time that editing it stamped with the real clock.
    expect(await refreshDemoDates(db, TODAY, { now: NOW })).toEqual({ status: "current", anchor: TODAY, tidied: 2 });
  });

  it("run day after day for three weeks, it never loses a workout and stays current", async () => {
    let count = (await snapshot()).sessions.length;
    for (let day = 1; day <= 21; day++) {
      const on = addDays(TODAY, day);
      expect(await refreshDemoDates(db, on, { now: new Date(`${on}T05:00:00+11:00`) })).toMatchObject({ status: "moved", days: 1, trainingDays: 0 });
      const now = (await snapshot()).sessions.filter((r) => r.id !== OWN_SESSION);
      expect(now.length + 1).toBeGreaterThanOrEqual(count);
      count = now.length + 1;
      expect(newestOf(now) < on).toBe(true);
      expect(newestOf(now) >= addDays(on, -4)).toBe(true);
    }
    // No day gets the same program twice (a workout done by hand may of course share a day with a seeded one).
    const doubled = await q(`select client_id from public.workout_sessions where client_id in (${demo}) and id <> '${OWN_SESSION}' group by client_id, performed_on having count(*) > 1`);
    expect(doubled).toEqual([]);
  }, 120_000);

  it("puts every table's own rules back afterwards", async () => {
    await expect(db.query(`update public.daily_logs set log_date = log_date + 1 where client_id = '${mine()}' and water_ml = 1234`)).rejects.toThrow();
    expect(await q("select tgname from pg_trigger where not tgisinternal and tgenabled = 'D'")).toEqual([]);
    expect(await q(`select id from public.clients where profile_id = '${profileId("mia")}'`)).toHaveLength(1);
  });
});

const newestOf = (rows: Row[]) => rows.map((r) => r.d).sort().at(-1) as string;
