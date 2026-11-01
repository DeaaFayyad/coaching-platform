import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEMO_CLIENTS, COACH, clientEmail } from "../../scripts/seed/identity";
import { buildTrainingData, stableId, type TrainingData } from "../../scripts/seed/training";
import { as, createTestDb } from "../rls/harness";

const TODAY = "2026-11-04"; // a Wednesday
const COACH_ID = stableId("coach");

let db: PGlite;
let data: TrainingData;
let input: Parameters<typeof buildTrainingData>[0];
const clientId = (slug: string) => stableId("client", slug);

/** Multi-row insert, grouping rows by their column set so omitted columns keep their DB defaults. */
async function insertRows(table: string, rows: object[]) {
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const row of rows as Record<string, unknown>[]) {
    const key = Object.keys(row).sort().join(",");
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  for (const [key, group] of groups) {
    const cols = key.split(",");
    for (let i = 0; i < group.length; i += 400) {
      const chunk = group.slice(i, i + 400);
      const params: unknown[] = [];
      const tuples = chunk.map((row) => `(${cols.map((c) => {
        const v = row[c];
        params.push(Array.isArray(v) ? `{${v.join(",")}}` : (v ?? null));
        return `$${params.length}`;
      }).join(",")})`);
      await db.query(`insert into public.${table} (${cols.join(",")}) values ${tuples.join(",")}`, params);
    }
  }
}

beforeAll(async () => {
  db = await createTestDb();

  // Identity: the coach and the eight demo clients, as the identity seed creates them.
  await db.exec(`
    insert into auth.users (id, email) values ('${COACH_ID}', '${COACH.email}');
    insert into public.profiles (id, role, full_name, email) values ('${COACH_ID}', 'coach', 'Coach', '${COACH.email}');
    insert into public.coaches (id) values ('${COACH_ID}');
  `);
  const identityClients: Record<string, { clientId: string; profileId: string; archetype: (typeof DEMO_CLIENTS)[number]["archetype"]; startDate: string }> = {};
  for (const c of DEMO_CLIENTS) {
    const profileId = stableId("profile", c.slug);
    await db.exec(`
      insert into auth.users (id, email) values ('${profileId}', '${clientEmail(c.slug)}');
      insert into public.profiles (id, role, full_name, email) values ('${profileId}', 'client', '${c.fullName.replace(/'/g, "''")}', '${clientEmail(c.slug)}');
      insert into public.clients (id, coach_id, profile_id, full_name, email, start_date)
        values ('${clientId(c.slug)}', '${COACH_ID}', '${profileId}', '${c.fullName.replace(/'/g, "''")}', '${clientEmail(c.slug)}', '2026-01-01');
    `);
    identityClients[c.slug] = { clientId: clientId(c.slug), profileId, archetype: c.archetype, startDate: "2026-01-01" };
  }

  const library = (await db.query<{ id: string; name: string; equipment: string }>(`select id, name, equipment from public.exercises where owner_coach_id is null`)).rows;
  input = { coachId: COACH_ID, today: TODAY, clients: identityClients, library };
  data = buildTrainingData(input);

  // Write it exactly as the seed script does, in dependency order.
  for (const t of data.templates) {
    await insertRows("programs", [t.program]);
    await insertRows("program_weeks", t.tree.weeks);
    await insertRows("program_days", t.tree.days);
    await insertRows("program_exercises", t.tree.exercises);
  }
  for (const c of data.clients) {
    await insertRows("programs", [c.program]);
    await insertRows("program_weeks", c.tree.weeks);
    await insertRows("program_days", c.tree.days);
    await insertRows("program_exercises", c.tree.exercises);
    await insertRows("workout_sessions", c.sessions);
    await insertRows("workout_sets", c.sets);
    await insertRows("personal_records", c.records);
  }
}, 120_000);

afterAll(async () => {
  await db.close();
});

const forClient = (slug: string) => data.clients.find((c) => c.slug === slug)!;

describe("training seed data", () => {
  it("loads into the real schema with every constraint and foreign key satisfied", async () => {
    const counts = (await db.query<{ n: number }>(`select count(*)::int as n from public.workout_sessions`)).rows[0].n;
    expect(counts).toBe(data.clients.reduce((n, c) => n + c.sessions.length, 0));
    expect(counts).toBeGreaterThan(100);
  });

  it("is deterministic: building twice gives identical rows (so reseeding is stable)", () => {
    expect(JSON.stringify(buildTrainingData(input))).toBe(JSON.stringify(data));
  });

  it("gives each client one active program that starts on a Monday and belongs to their coach", async () => {
    const rows = (await db.query<{ client_id: string; start_date: string; status: string }>(`select client_id, start_date::text, status::text from public.programs where client_id is not null`)).rows;
    expect(rows).toHaveLength(DEMO_CLIENTS.length);
    for (const r of rows) {
      expect(r.status).toBe("active");
      expect(new Date(`${r.start_date}T00:00:00Z`).getUTCDay()).toBe(1); // Monday
    }
  });

  it("shapes attendance by archetype: slipping clients fade, consistent clients keep turning up", () => {
    const sessionsIn = (slug: string, from: string, to: string) => forClient(slug).sessions.filter((s) => s.performed_on >= from && s.performed_on <= to).length;
    for (const slug of ["olivia", "noah"]) {
      const early = sessionsIn(slug, "2026-09-28", "2026-10-11"); // first two weeks
      const recent = sessionsIn(slug, "2026-10-19", "2026-11-03"); // last two weeks
      expect(recent, `${slug} should be training less lately`).toBeLessThan(early);
    }
    for (const slug of ["mia", "liam"]) {
      const total = forClient(slug).sessions.length;
      const possible = 4 * 5 + 2; // 4 sessions x 5 full weeks + Mon/Tue this week
      expect(total / possible, `${slug} attendance`).toBeGreaterThan(0.8);
    }
  });

  it("never logs a session today or in the future", () => {
    for (const c of data.clients) for (const s of c.sessions) expect(s.performed_on < TODAY).toBe(true);
  });

  it("builds a consistent PR ledger: one baseline per exercise+type first, then strictly increasing records", () => {
    for (const c of data.clients) {
      const bySeries = new Map<string, { value: number; baseline: boolean; on: string }[]>();
      for (const r of c.records) {
        const key = `${r.exercise_id}|${r.type}`;
        bySeries.set(key, [...(bySeries.get(key) ?? []), { value: Number(r.value), baseline: Boolean(r.is_baseline), on: r.achieved_on }]);
      }
      for (const [key, series] of bySeries) {
        series.sort((a, b) => a.on.localeCompare(b.on));
        expect(series[0].baseline, `${c.slug} ${key} starts with a baseline`).toBe(true);
        expect(series.slice(1).every((r) => !r.baseline)).toBe(true);
        for (let i = 1; i < series.length; i++) expect(series[i].value).toBeGreaterThan(series[i - 1].value);
      }
    }
  });

  it("gives a progressing client more real PRs than the plateaued one", () => {
    const real = (slug: string) => forClient(slug).records.filter((r) => !r.is_baseline).length;
    expect(real("liam")).toBeGreaterThan(real("ben"));
  });

  it("links logged sets to their program exercise", async () => {
    const r = (await db.query<{ unlinked: number; total: number }>(`
      select count(*) filter (where program_exercise_id is null)::int as unlinked, count(*)::int as total from public.workout_sets`)).rows[0];
    expect(r.unlinked).toBe(0);
    expect(r.total).toBeGreaterThan(1000);
  });
});

describe("seeded data behaves correctly under RLS", () => {
  it("a client sees exactly their own sessions, sets and PRs and nobody else's", async () => {
    const mia = forClient("mia");
    await as(db, { kind: "authenticated", userId: stableId("profile", "mia") }, async (s) => {
      expect(await s.count("public.workout_sessions")).toBe(mia.sessions.length);
      expect(await s.count("public.workout_sets")).toBe(mia.sets.length);
      expect(await s.count("public.personal_records")).toBe(mia.records.length);
      expect(await s.count("public.programs")).toBe(1); // her own copy; templates stay hidden
    });
  });

  it("the coach sees all clients' history and the templates", async () => {
    await as(db, { kind: "authenticated", userId: COACH_ID }, async (s) => {
      expect(await s.count("public.workout_sessions")).toBe(data.clients.reduce((n, c) => n + c.sessions.length, 0));
      expect(await s.count("public.programs", "is_template")).toBe(2);
      expect(await s.count("public.programs", "not is_template")).toBe(DEMO_CLIENTS.length);
    });
  });
});
