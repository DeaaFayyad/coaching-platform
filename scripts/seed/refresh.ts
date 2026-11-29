/**
 * Moves the demo's history forward so it is current again: `npm run seed:refresh`. Seed data is dated from the day it was made, so
 * a few days later everyone looks as if they stopped logging. This shifts what the seed wrote by the number of days since, and
 * touches only the demo coach's demo clients (`...@example.com` accounts): never another account, and never anything made after
 * the seed (your own testing stays on the days you did it).
 *
 *  - Most things (food, weigh-ins, habits, check-ins, quick logs, notes, messages, requests, recaps) move by exactly that many
 *    days, and each check-in weekday turns with them.
 *  - Training moves by whole weeks (rounded down), so a Monday session stays on a Monday and on its program day and nothing is
 *    ever pushed into the future or removed. The days left over (up to six) are filled by repeating the same weekday's workout
 *    from the week before, on the next week of the program. Weekly summaries move by whole weeks too: they start on Mondays.
 *  - Risk scores are removed; they are worked out again the next time they are looked at.
 *  - Clock times are kept, so something done in the evening of the seed day would now be this evening, which may not have come yet:
 *    any demo time later than now is set to now (also on a run that has nothing to move).
 *
 * It all happens in one transaction, with the tables' own triggers (some forbid changing a date) paused inside it.
 */
import { addDays, daysBetween, isYmd, type YMD } from "../../src/lib/format/au";

/** What both `pg` and the in-process test database offer. */
export interface Queryable {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
}

export const COACH_EMAIL = "coach.demo@example.com";
const DEMO_LIKE = "%.demo@example.com";
const INVITED_EMAIL = "sam.rivera.invited@example.com";
/** Used to move rows out of each other's way where one row per day is allowed. A multiple of seven, so Mondays stay Mondays. */
const FAR = 14_000;

export type RefreshResult =
  | { status: "no_demo" }
  | { status: "current"; anchor: YMD; tidied: number }
  | { status: "moved"; anchor: YMD; days: number; trainingDays: number; clients: number; addedSessions: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** An id list read from this database, written back into a statement. Anything that is not a uuid is refused. */
function ids(values: string[]): string {
  if (!values.every((v) => UUID.test(v))) throw new Error("Unexpected id.");
  return `'{${values.join(",")}}'::uuid[]`;
}

const rowsOf = async <T>(db: Queryable, sql: string, params?: unknown[]) => (await db.query(sql, params)).rows as T[];

export async function demoCoachId(db: Queryable): Promise<string | null> {
  const [coach] = await rowsOf<{ id: string }>(db, "select id::text as id from auth.users where email = $1", [COACH_EMAIL]);
  return coach?.id ?? null;
}

/** Remembers the day the demo was last made current. */
export async function markCurrent(db: Queryable, coachId: string, today: YMD): Promise<void> {
  await db.query("update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('demo_seeded_on', $1::text) where id = $2", [today, coachId]);
}

/** The day the demo's history ends: remembered by the seed; for older seeds, the day the invited client was added. */
async function anchorOf(db: Queryable, coachId: string, clients: string): Promise<YMD | null> {
  const [meta] = await rowsOf<{ d: string | null }>(db, "select raw_user_meta_data ->> 'demo_seeded_on' as d from auth.users where id = $1", [coachId]);
  if (meta?.d && isYmd(meta.d)) return meta.d;
  const [invited] = await rowsOf<{ d: string | null }>(db, "select start_date::text as d from public.clients where coach_id = $1 and email = $2", [coachId, INVITED_EMAIL]);
  if (invited?.d && isYmd(invited.d)) return invited.d;
  const [newest] = await rowsOf<{ d: string | null }>(
    db,
    `select max(d)::text as d from (
       select max(log_date) as d from public.food_log_entries where client_id = any(${clients})
       union all select max(log_date) from public.quick_logs where client_id = any(${clients})
       union all select max((created_at at time zone 'Australia/Sydney')::date) from public.messages where client_id = any(${clients})
     ) x`,
  );
  return newest?.d && isYmd(newest.d) ? newest.d : null;
}

interface Move {
  table: string;
  /** Which rows belong to the demo. */
  scope: string;
  /** Which of them are history the seed wrote (as opposed to something done since). */
  when?: string;
  dates?: string[];
  times?: string[];
  /** Set when there is one row per owner per day: the column that owns it, and its date (listed in `dates` too). */
  onePerDay?: { owner: string; date: string };
}

/** With `dryRun`, everything is done and then rolled back: it says what would move, and proves the database would allow it. */
export async function refreshDemoDates(db: Queryable, today: YMD, options: { dryRun?: boolean; now?: Date } = {}): Promise<RefreshResult> {
  if (!isYmd(today)) throw new Error("Bad date.");
  const coachId = await demoCoachId(db);
  if (!coachId) return { status: "no_demo" };

  const clientRows = await rowsOf<{ id: string; demo: boolean }>(
    db,
    `select c.id::text as id,
            case when c.profile_id is null then c.email like '%@example.com' else coalesce(u.email like $2, false) end as demo
       from public.clients c left join auth.users u on u.id = c.profile_id
      where c.coach_id = $1`,
    [coachId, DEMO_LIKE],
  );
  const demo = clientRows.filter((c) => c.demo).map((c) => c.id);
  if (demo.length === 0) return { status: "no_demo" };
  const clients = ids(demo);
  const others = ids(clientRows.filter((c) => !c.demo).map((c) => c.id));
  const users = ids((await rowsOf<{ id: string }>(db, "select id::text as id from auth.users where email like $1", [DEMO_LIKE])).map((u) => u.id));

  const anchor = await anchorOf(db, coachId, clients);
  if (!anchor) return { status: "no_demo" };
  const days = Math.max(0, daysBetween(anchor, today));
  const now = `timestamptz '${(options.now ?? new Date()).toISOString()}'`;
  const weeks = Math.floor(days / 7) * 7;
  /** Where the training the seed wrote ends once moved; from here to yesterday is filled from the week before. */
  const gapStart = addDays(anchor, weeks);

  const coach = ids([coachId]);
  const mine = `client_id = any(${clients})`;
  const byCoach = `coach_id = any(${coach})`;
  const until = (column: string) => `${column} <= date '${anchor}'`;
  const madeBy = (column = "created_at") => `(${column} at time zone 'Australia/Sydney')::date <= date '${anchor}'`;
  const seededCheckIns = `check_in_id in (select id from public.check_ins where ${mine} and ${until("due_on")})`;

  // Children first: several are picked by their parent's date, which must not have moved yet.
  const exact: Move[] = [
    { table: "check_in_notes", scope: mine, when: seededCheckIns, times: ["updated_at"] },
    { table: "check_in_answers", scope: mine, when: seededCheckIns, times: ["created_at"] },
    { table: "check_ins", scope: mine, when: until("due_on"), dates: ["due_on"], times: ["submitted_at", "reviewed_at", "created_at", "updated_at"], onePerDay: { owner: "client_id", date: "due_on" } },
    { table: "body_metrics", scope: mine, when: until("measured_on"), dates: ["measured_on"], times: ["created_at", "updated_at"], onePerDay: { owner: "client_id", date: "measured_on" } },
    { table: "daily_logs", scope: mine, when: until("log_date"), dates: ["log_date"], times: ["created_at", "updated_at"], onePerDay: { owner: "client_id", date: "log_date" } },
    { table: "food_log_entries", scope: mine, when: until("log_date"), dates: ["log_date"], times: ["created_at", "updated_at"] },
    { table: "progress_photos", scope: mine, when: until("taken_on"), dates: ["taken_on"], times: ["created_at"] },
    { table: "habit_logs", scope: mine, when: until("log_date"), dates: ["log_date"], times: ["created_at"], onePerDay: { owner: "habit_id", date: "log_date" } },
    { table: "habits", scope: mine, when: madeBy(), times: ["created_at", "updated_at"] },
    { table: "quick_logs", scope: mine, when: until("log_date"), dates: ["log_date"], times: ["created_at", "updated_at"], onePerDay: { owner: "client_id", date: "log_date" } },
    { table: "journal_entries", scope: mine, when: madeBy(), times: ["created_at", "updated_at"] },
    { table: "messages", scope: mine, when: madeBy(), times: ["created_at", "read_at"] },
    { table: "threads", scope: mine, when: madeBy(), times: ["created_at"] },
    { table: "notifications", scope: `recipient_id = any(${users}) and not coalesce(data ->> 'client_id', '') = any(${others}::text[])`, when: madeBy(), times: ["created_at", "read_at", "emailed_at"] },
    { table: "attention_flags", scope: mine, when: madeBy(), times: ["created_at", "resolved_at"] },
    { table: "analytics_events", scope: `(${mine} or (client_id is null and user_id = any(${users})))`, when: madeBy(), times: ["created_at"] },
    { table: "recaps", scope: mine, when: madeBy(), dates: ["period_start", "period_end"], times: ["released_at", "created_at", "updated_at"] },
    { table: "recap_shares", scope: mine, when: madeBy(), times: ["created_at"] },
    { table: "request_submission_notes", scope: mine, when: madeBy(), times: ["created_at"] },
    { table: "request_events", scope: mine, when: madeBy(), times: ["created_at"] },
    { table: "request_submissions", scope: mine, when: madeBy(), times: ["created_at", "reviewed_at"] },
    { table: "request_suggestions", scope: mine, when: madeBy(), times: ["created_at"] },
    { table: "coach_requests", scope: mine, when: madeBy(), dates: ["due_on"], times: ["created_at", "updated_at", "closed_at"] },
    { table: "nutrition_targets", scope: mine, when: madeBy(), dates: ["effective_from"], times: ["created_at"] },
    { table: "ai_insights", scope: `${byCoach} and (client_id is null or ${mine})`, when: madeBy(), times: ["created_at", "feedback_at"] },
    { table: "client_private", scope: mine, dates: ["renewal_date"], times: ["created_at", "updated_at"] },
    { table: "invites", scope: mine, times: ["created_at", "expires_at", "accepted_at", "revoked_at", "delivered_at"] },
    { table: "clients", scope: `id = any(${clients})`, dates: ["start_date"], times: ["created_at", "updated_at"] },
  ];
  const training: Move[] = [
    { table: "session_media_comments", scope: `media_id in (select id from public.session_media where ${mine})`, when: madeBy(), times: ["created_at"] },
    { table: "session_media", scope: mine, when: madeBy(), times: ["created_at"] },
    { table: "session_reactions", scope: mine, when: madeBy(), times: ["created_at"] },
    { table: "session_comments", scope: mine, when: madeBy(), times: ["created_at"] },
    { table: "progression_decisions", scope: mine, when: madeBy(), times: ["created_at"] },
    { table: "readiness_checks", scope: mine, when: until("check_date"), dates: ["check_date"], times: ["created_at"], onePerDay: { owner: "client_id", date: "check_date" } },
    { table: "personal_records", scope: mine, when: until("achieved_on"), dates: ["achieved_on"], times: ["created_at"] },
    { table: "workout_sets", scope: mine, when: `session_id in (select id from public.workout_sessions where ${mine} and ${until("performed_on")})`, times: ["created_at"] },
    { table: "workout_sessions", scope: mine, when: until("performed_on"), dates: ["performed_on"], times: ["started_at", "completed_at", "created_at", "updated_at"] },
    { table: "programs", scope: `${byCoach} and (client_id is null or ${mine})`, when: madeBy(), dates: ["start_date"], times: ["created_at", "updated_at", "archived_at"] },
  ];
  const weekly: Move[] = [{ table: "weekly_digests", scope: mine, when: madeBy(), dates: ["week_start"], times: ["approved_at", "created_at", "updated_at"], onePerDay: { owner: "client_id", date: "week_start" } }];

  const touched = [...new Set([...exact, ...training, ...weekly].map((m) => m.table).concat("milestones", "hub_notes", "check_in_schedules", "risk_scores"))];

  const run = (sql: string) => db.query(sql);
  const count = async (sql: string) => (await db.query(sql)).rows.length;

  /** Anything the demo "did" later than now is set to now. Expiry times are meant to be in the future and are left alone. */
  async function tidy(): Promise<number> {
    let changed = 0;
    for (const m of [...exact, ...training, ...weekly, { table: "milestones", scope: mine, times: ["created_at", "seen_at", "celebrated_at"] }, { table: "hub_notes", scope: mine, times: ["created_at"] }] as Move[])
      for (const column of m.times ?? []) if (column !== "expires_at") changed += await count(`update public.${m.table} set ${column} = ${now} where (${m.scope}) and ${column} > ${now} returning 1`);
    await run(`update public.threads t set last_message_at = (select max(created_at) from public.messages m where m.thread_id = t.id) where t.${mine} and exists (select 1 from public.messages m where m.thread_id = t.id)`);
    return changed;
  }

  /** Moves one table's seeded rows by `by` days. */
  async function move(m: Move, by: number) {
    if (by === 0) return;
    const where = m.when ? `(${m.scope}) and (${m.when})` : `(${m.scope})`;
    const times = (m.times ?? []).map((c) => `${c} = ${c} + make_interval(days => ${by})`);
    const dates = (m.dates ?? []).map((c) => `${c} = ${c} + ${by}`);
    if (!m.onePerDay) return void (await run(`update public.${m.table} set ${[...dates, ...times].join(", ")} where ${where}`));
    // One row per day: lift them all far out of the way, drop any whose new day is already taken by something newer, set them down.
    const { owner, date } = m.onePerDay;
    const lifted = `${date} > date '${anchor}' + ${FAR / 2}`;
    await run(`update public.${m.table} set ${date} = ${date} + ${FAR} where ${where}`);
    await run(`delete from public.${m.table} t where (${m.scope}) and t.${lifted} and exists (select 1 from public.${m.table} o where o.${owner} = t.${owner} and o.${date} = t.${date} - ${FAR - by})`);
    const others2 = (m.dates ?? []).filter((c) => c !== date).map((c) => `${c} = ${c} + ${by}`);
    await run(`update public.${m.table} set ${[`${date} = ${date} - ${FAR - by}`, ...others2, ...times].join(", ")} where (${m.scope}) and ${lifted}`);
  }

  await run("begin");
  try {
    await run("set local time zone 'Australia/Sydney'");
    for (const t of touched) await run(`alter table public.${t} disable trigger user`);

    if (days === 0) {
      const tidied = await tidy();
      for (const t of touched) await run(`alter table public.${t} enable trigger user`);
      await run(options.dryRun ? "rollback" : "commit");
      return { status: "current", anchor, tidied };
    }

    // Dates written inside a recap's stored numbers.
    await run(`update public.recaps set stats = stats
        || jsonb_build_object('periodStart', ((stats ->> 'periodStart')::date + ${days})::text, 'periodEnd', ((stats ->> 'periodEnd')::date + ${days})::text)
        || jsonb_build_object('prs', coalesce((select jsonb_agg(p || jsonb_build_object('on', ((p ->> 'on')::date + ${days})::text)) from jsonb_array_elements(stats -> 'prs') p), '[]'::jsonb))
      where ${mine} and ${madeBy()} and stats ? 'periodStart'`);

    for (const m of exact) await move(m, days);
    for (const m of training) await move(m, weeks);
    for (const m of weekly) await move(m, weeks);

    await run(`update public.check_in_schedules set weekday = (weekday + ${days}) % 7 where ${mine}`);

    // The days since the moved history ends: each repeats the finished workout of a week before, where there was one and nothing
    // is there already, on the next week of the same program day. No records are made: the numbers are last week's again.
    await run(`create temporary table repeats on commit drop as
      select s.id as source, gen_random_uuid() as id, coalesce(next_day.id, s.program_day_id) as day_id
        from public.workout_sessions s
        left join public.program_days d on d.id = s.program_day_id
        left join public.program_weeks w on w.id = d.week_id
        left join public.program_weeks next_week on next_week.program_id = w.program_id and next_week.position = w.position + 1
        left join public.program_days next_day on next_day.week_id = next_week.id and next_day.position = d.position
       where s.${mine} and s.completed_at is not null
         and s.performed_on between date '${gapStart}' - 7 and date '${today}' - 8
         and s.performed_on + 7 >= date '${gapStart}'
         and not exists (select 1 from public.workout_sessions o where o.client_id = s.client_id and o.performed_on = s.performed_on + 7)`);
    const addedSessions = await count(`insert into public.workout_sessions (id, client_id, program_id, program_day_id, title, performed_on, started_at, completed_at, notes, description, created_at, updated_at)
      select r.id, s.client_id, s.program_id, r.day_id, s.title, s.performed_on + 7, s.started_at + interval '7 days', s.completed_at + interval '7 days', s.notes, s.description, s.created_at + interval '7 days', s.updated_at + interval '7 days'
        from repeats r join public.workout_sessions s on s.id = r.source
      returning id`);
    await run(`insert into public.workout_sets (session_id, client_id, exercise_id, program_exercise_id, position, set_number, reps, weight_kg, rpe, is_warmup, set_type, duration_seconds, distance_m, note, created_at)
      select r.id, t.client_id, t.exercise_id, coalesce(next_exercise.id, t.program_exercise_id), t.position, t.set_number, t.reps, t.weight_kg, t.rpe, t.is_warmup, t.set_type, t.duration_seconds, t.distance_m, t.note, t.created_at + interval '7 days'
        from repeats r
        join public.workout_sets t on t.session_id = r.source
        left join public.program_exercises planned on planned.id = t.program_exercise_id
        left join public.program_exercises next_exercise on next_exercise.day_id = r.day_id and next_exercise.position = planned.position`);

    // Milestones: a PR or comeback key ends in its date, so the key moves with it; otherwise the same record would be found
    // again under the new date and celebrated twice. Training milestones move with training, the rest with everything else.
    const trained = "kind in ('pr', 'sessions', 'kg', 'streak', 'comeback')";
    const offset = `(case when ${trained} then ${weeks} else ${days} end)`;
    const dated = "'[0-9]{4}-[0-9]{2}-[0-9]{2}~$'";
    const newKey = (column: string, by: string) => `regexp_replace(${column}, ${dated}, (substring(${column} from '([0-9]{4}-[0-9]{2}-[0-9]{2})~$')::date + ${by})::text)`;
    await run(`create temporary table moved_milestones on commit drop as select id from public.milestones where ${mine} and ${until("achieved_on")}`);
    await run("update public.milestones set key = key || '~' where id in (select id from moved_milestones)");
    await run(`delete from public.milestones t where t.id in (select id from moved_milestones) and exists (
        select 1 from public.milestones o where o.client_id = t.client_id and o.key = case when t.key ~ ${dated} then ${newKey("t.key", `(case when t.${trained} then ${weeks} else ${days} end)`)} else rtrim(t.key, '~') end)`);
    await run(`update public.milestones set
        key = case when key ~ ${dated} then ${newKey("key", offset)} else rtrim(key, '~') end,
        achieved_on = achieved_on + ${offset},
        seen_at = seen_at + make_interval(days => ${offset}),
        celebrated_at = celebrated_at + make_interval(days => ${offset}),
        created_at = created_at + make_interval(days => ${offset})
      where id in (select id from moved_milestones)`);
    // A pinned note points at a milestone by its key.
    await run(`update public.hub_notes set milestone_key = regexp_replace(milestone_key, '[0-9]{4}-[0-9]{2}-[0-9]{2}$', (substring(milestone_key from '[0-9]{4}-[0-9]{2}-[0-9]{2}$')::date + ${weeks})::text)
      where ${mine} and ${madeBy()} and milestone_key ~ '^(pr|comeback):.*[0-9]{4}-[0-9]{2}-[0-9]{2}$'`);
    await move({ table: "hub_notes", scope: mine, when: madeBy(), times: ["created_at"] }, days);

    await run(`delete from public.risk_scores where ${mine}`);
    await tidy(); // also points each thread at its newest message

    for (const t of touched) await run(`alter table public.${t} enable trigger user`);
    await markCurrent(db, coachId, today);
    await run(options.dryRun ? "rollback" : "commit");
    return { status: "moved", anchor, days, trainingDays: weeks, clients: demo.length, addedSessions };
  } catch (e) {
    await run("rollback");
    throw e;
  }
}
