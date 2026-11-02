import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bulkInsert } from "../../scripts/seed/db";
import { DEMO_CLIENTS, type IdentityResult } from "../../scripts/seed/identity";
import { seedCheckIns } from "../../scripts/seed/checkins";
import { seedHonest } from "../../scripts/seed/honest";
import { seedNutrition } from "../../scripts/seed/nutrition";
import { seedPhotos } from "../../scripts/seed/photos";
import { addDays } from "../../src/lib/format/au";
import { COACH_ID, clientId, profileId } from "./helpers";

type Call = { table: string; op: string; rows: object[]; options: unknown };

/** Stands in for the Supabase service client and records how every write is made. */
function recorder() {
  const calls: Call[] = [];
  const result = { data: [], error: null, count: 0 };
  const from = (table: string) => {
    const b: unknown = new Proxy(
      {},
      {
        get: (_t, prop) => {
          if (prop === "then")
            return (
              res: (v: unknown) => unknown,
              rej: (e: unknown) => unknown,
            ) => Promise.resolve(result).then(res, rej);
          if (prop === "insert")
            return (rows: object | object[], options?: unknown) => (
              calls.push({
                table,
                op: "insert",
                rows: Array.isArray(rows) ? rows : [rows],
                options,
              }),
              b
            );
          return () => b;
        },
      },
    );
    return b;
  };
  const storage = {
    from: () => ({
      upload: async () => ({ error: null }),
      remove: async () => ({ error: null }),
    }),
  };
  return { admin: { from, storage } as never, calls };
}

const TODAY = "2026-11-04";
const identity = (): IdentityResult => ({
  coachId: COACH_ID,
  coachEmail: "coach.demo@example.com",
  clientEmails: [],
  clients: Object.fromEntries(
    DEMO_CLIENTS.map((c) => [
      c.slug,
      {
        clientId: clientId(c.slug),
        profileId: profileId(c.slug),
        archetype: c.archetype,
        startDate: addDays(TODAY, -c.startDaysAgo),
      },
    ]),
  ),
});

describe("how the seed writes to the database", () => {
  it("every bulk insert tells PostgREST that a missing key means 'use the column default'", async () => {
    // The default is the opposite: a key that one row lacks becomes NULL, so a `not null default false` column such as
    // food_log_entries.flagged rejects the whole chunk and the seed stops half way. This is what broke the hosted seed.
    const { admin, calls } = recorder();
    const id = identity();
    await seedNutrition({ admin, password: "x" }, id, TODAY);
    await seedPhotos({ admin, password: "x" }, id, TODAY);
    await seedCheckIns({ admin, password: "x" }, id, TODAY);
    await seedHonest({ admin, password: "x" }, id, TODAY);
    const inserts = calls.filter((c) => c.op === "insert");
    expect(new Set(inserts.map((c) => c.table))).toEqual(
      new Set([
        "foods",
        "recipes",
        "meal_plans",
        "meal_plan_days",
        "nutrition_targets",
        "food_log_entries",
        "daily_logs",
        "favourite_foods",
        "saved_meals",
        "body_metrics",
        "habits",
        "habit_logs",
        "progress_photos",
        "check_in_forms",
        "check_in_schedules",
        "check_ins",
        "check_in_notes",
        "check_in_answers",
        "attention_flags",
        "threads",
        "messages",
        "notifications",
        "hub_preferences",
        "hub_notes",
        "quick_logs",
        "journal_entries",
        "recaps",
        "recap_shares",
        "analytics_events",
      ]),
    );
    for (const c of inserts)
      expect(c.options, c.table).toEqual({ defaultToNull: false });
  });

  it("the entries really are uneven, which is why the option matters", async () => {
    const { admin, calls } = recorder();
    await seedNutrition({ admin, password: "x" }, identity(), TODAY);
    const shapes = new Set(
      calls
        .filter((c) => c.table === "food_log_entries")
        .flatMap((c) => c.rows.map((r) => Object.keys(r).sort().join(","))),
    );
    expect(shapes.size).toBeGreaterThan(1);
  });

  it("bulkInsert chunks, passes the option, and names the table when it fails", async () => {
    const { admin, calls } = recorder();
    await bulkInsert(
      admin,
      "habits",
      Array.from({ length: 900 }, (_, i) => ({ n: i })),
    );
    expect(calls.map((c) => c.rows.length)).toEqual([400, 400, 100]);
    const failing = {
      from: () => ({
        insert: async () => ({
          error: { message: 'null value in column "flagged"' },
        }),
      }),
    } as never;
    await expect(bulkInsert(failing, "food_log_entries", [{}])).rejects.toThrow(
      /^food_log_entries: null value/,
    );
  });

  it("no seed module bulk-inserts around the helper", () => {
    const dir = path.resolve(__dirname, "../../scripts/seed");
    const allowed: Record<string, RegExp[]> = {
      "db.ts": [/\.insert\(/],
      "identity.ts": [/from\("clients"\)\.insert\(row\)/], // one row, no uneven keys
      "training.ts": [/from\("exercises"\)\.insert\(\{/], // one row
      "invited.ts": [/from\("clients"\)\.insert\(row\)/, /from\("invites"\)\.insert\(\{/], // one row each
    };
    const offenders: string[] = [];
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
      readFileSync(path.join(dir, file), "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (!/\.insert\(/.test(line)) return;
          if ((allowed[file] ?? []).some((re) => re.test(line))) return;
          offenders.push(`${file}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(offenders).toEqual([]);
  });
});

describe("demo progress photos", () => {
  it("plans photos only for clients who have them, inside the client's own folder, after they started, once per day and pose", async () => {
    const { buildPhotoPlan, renderSilhouette } =
      await import("../../scripts/seed/photos");
    const id = identity();
    const plan = buildPhotoPlan({ today: TODAY, clients: id.clients });
    expect(plan.length).toBeGreaterThan(8);
    expect(new Set(plan.map((p) => p.path)).size).toBe(plan.length);
    for (const p of plan) {
      expect(p.path.startsWith(`${p.clientId}/`), p.path).toBe(true);
      expect(
        p.takenOn <= TODAY && p.takenOn >= id.clients[p.slug].startDate,
        p.path,
      ).toBe(true);
    }
    // Mia has a before and an after, so the then-vs-now views have something to compare.
    const mia = plan.filter((p) => p.slug === "mia" && p.pose === "front");
    expect(mia.length).toBeGreaterThanOrEqual(2);
    expect(mia[mia.length - 1].build).toBeLessThan(mia[0].build);
    // The picture is a real PNG that stays small.
    const png = renderSilhouette({ pose: "front", build: 1, hue: 200 });
    expect([...png.subarray(0, 8)]).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect(png.length).toBeLessThan(40_000);
  });
});
