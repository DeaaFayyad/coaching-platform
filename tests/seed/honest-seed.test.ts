import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildCheckInData } from "../../scripts/seed/checkins";
import { DEMO_CLIENTS } from "../../scripts/seed/identity";
import { buildHonestData, type HonestData } from "../../scripts/seed/honest";
import { addDays } from "../../src/lib/format/au";
import { detectPatterns } from "../../src/lib/honest/patterns";
import { recapStatsSchema } from "../../src/lib/recaps/view";
import { screenText } from "../../src/lib/safety/screen";
import { as, createTestDb } from "../rls/harness";
import { COACH_ID, clientId, insertRows, loadIdentity, profileId } from "./helpers";

// A Monday, a Wednesday and a Friday: the stories must hold whatever day the seed is run on.
const DATES = ["2026-11-02", "2026-11-04", "2026-11-06"];

describe.each(DATES)("Part 2 seed data, run on %s", (TODAY) => {
  let db: PGlite;
  let data: HonestData;
  let flags: { client_id?: string; source_type?: string; source_id?: string; via?: string; category?: string }[] = [];

  beforeAll(async () => {
    db = await createTestDb();
    const clients = await loadIdentity(db);
    for (const c of DEMO_CLIENTS) clients[c.slug].startDate = addDays(TODAY, -c.startDaysAgo);
    // Real check-ins too, so the sealing rule has something to decide with.
    const checkIns = buildCheckInData({ coachId: COACH_ID, today: TODAY, clients });
    await insertRows(db, "check_in_forms", checkIns.forms);
    await insertRows(db, "check_in_schedules", checkIns.schedules);
    await insertRows(db, "check_ins", checkIns.checkIns);
    data = buildHonestData({ coachId: COACH_ID, today: TODAY, clients });
    for (const table of ["hub_preferences", "hub_notes", "quick_logs", "journal_entries", "recaps", "recap_shares", "analytics_events"] as const) await insertRows(db, table, data[table]);
    // The check-in flags and the consented one, through the real guard: a flag from a private note would be refused here.
    await insertRows(db, "attention_flags", [...checkIns.flags, ...data.attention_flags]);
    flags = [...checkIns.flags, ...data.attention_flags];
  }, 120_000);

  afterAll(async () => {
    await db.close();
  });

  const logsOf = (slug: string) => data.quick_logs.filter((q) => q.client_id === clientId(slug));
  const asWeek = (slug: string) => logsOf(slug).map((q) => ({ date: q.log_date as string, training: (q.training ?? null) as never, nutrition: (q.nutrition ?? null) as never, reasons: (q.reasons ?? []) as never }));

  it("loads into the real schema: every constraint, check and trigger accepted it", () => {
    expect(data.quick_logs.length).toBeGreaterThan(80);
    expect(data.journal_entries.length).toBeGreaterThanOrEqual(7);
    expect(data.recaps).toHaveLength(3);
    expect(data.analytics_events.length).toBeGreaterThan(300);
  });

  it("no flag in the demo comes from a private note, except the one the client asked for, which has no words in it", async () => {
    const privateIds = new Set([...data.journal_entries, ...data.quick_logs].filter((e) => e.visibility === "private").map((e) => e.id as string));
    expect(privateIds.size).toBeGreaterThan(0);
    const fromPrivate = flags.filter((f) => privateIds.has(f.source_id as string));
    expect(fromPrivate.map((f) => [f.client_id, f.via, f.category])).toEqual([[clientId("olivia"), "request", "other"]]);
    // Mia's private note about the scale is the case that matters: she has no flag at all.
    expect(flags.filter((f) => f.client_id === clientId("mia"))).toEqual([]);
    // ... and the coach sees the request, but not the note it is about.
    await as(db, { kind: "authenticated", userId: COACH_ID }, async (s) => {
      expect(await s.count("public.attention_flags", `via = 'request' and client_id = '${clientId("olivia")}'`)).toBe(1);
      expect(await s.count("public.journal_entries", `client_id = '${clientId("olivia")}' and visibility = 'private'`)).toBe(0);
    });
  });

  it("tells varied stories: steady, brand new, plateau, a stressed run of off days, gone quiet", () => {
    expect(logsOf("mia").length).toBeGreaterThan(12);
    expect(logsOf("chloe").length).toBe(5);
    expect(logsOf("noah").length).toBe(3);
    expect(data.hub_preferences.some((p) => p.client_id === clientId("chloe"))).toBe(false); // Chloe has not set a goal yet, so she sees the setup
    expect(data.hub_preferences.find((p) => p.client_id === clientId("mia"))?.chosen_by).toBe("client");
  });

  it("the rules find the patterns the stories were written to contain", () => {
    expect(detectPatterns(asWeek("ben")).map((p) => p.id)).toContain("weekend_off");
    expect(detectPatterns(asWeek("olivia")).map((p) => p.id)).toEqual(expect.arrayContaining(["run_of_off_days", "stress"]));
    expect(detectPatterns(asWeek("jack")).map((p) => p.id)).toContain("sick_or_injured");
    expect(detectPatterns(asWeek("priya")).map((p) => p.id)).toContain("poor_sleep");
    expect(detectPatterns(asWeek("mia")).map((p) => p.id)).not.toContain("run_of_off_days");
  });

  it("the coach can never read anything marked 'Just for me', and only the shared ones appear at all", async () => {
    const privQuick = data.quick_logs.filter((q) => q.visibility === "private").length;
    const privJournal = data.journal_entries.filter((j) => j.visibility === "private").length;
    expect(privQuick).toBeGreaterThan(0);
    expect(privJournal).toBeGreaterThanOrEqual(2);
    await as(db, { kind: "authenticated", userId: COACH_ID }, async (s) => {
      expect(await s.count("public.quick_logs", "visibility = 'private'")).toBe(0);
      expect(await s.count("public.journal_entries", "visibility = 'private'")).toBe(0);
      expect(await s.count("public.journal_entries", "body ilike '%not ready to share%'")).toBe(0);
    });
    // The client herself reads all of her own.
    await as(db, { kind: "authenticated", userId: profileId("olivia") }, async (s) => {
      expect(await s.count("public.journal_entries", "visibility = 'private'")).toBe(1);
    });
  });

  it("what a coach can read is only ever what was shared, and released by the seal's rule", async () => {
    await as(db, { kind: "authenticated", userId: COACH_ID }, async (s) => {
      const readable = await s.count("public.quick_logs");
      expect(readable).toBeLessThanOrEqual(data.quick_logs.filter((q) => q.visibility === "coach").length);
      expect(await s.count("public.journal_entries")).toBeLessThanOrEqual(data.journal_entries.filter((j) => j.visibility === "coach").length);
    });
  });

  it("no usage event exists for a private log or note, so the coach cannot tell one was written", () => {
    expect(data.analytics_events.filter((e) => e.name === "quick_log_completed")).toHaveLength(data.quick_logs.filter((q) => q.visibility === "coach").length);
    expect(data.analytics_events.filter((e) => e.name === "journal_entry_created")).toHaveLength(data.journal_entries.filter((j) => j.visibility === "coach").length);
  });

  it("recaps carry valid stats for the right month, are all released, and have the shares the story says", () => {
    for (const r of data.recaps) {
      const stats = recapStatsSchema.parse(r.stats);
      expect(stats.dayNumber).toBe(r.day_number);
      expect(r.status).toBe("released");
      expect((r.caption ?? "").length).toBeLessThanOrEqual(400);
      expect(r.caption ?? "").not.toMatch(/weight|streak|missed|lost/i);
    }
    expect(data.recap_shares.filter((s) => s.recap_id === data.recaps.find((r) => r.client_id === clientId("mia") && r.day_number === 30)?.id)).toHaveLength(2);
  });

  it("the demo clients' own words are screened like anyone's: nothing in the seed trips the safety screen by accident", () => {
    const flagged = [...data.quick_logs.map((q) => q.note), ...data.journal_entries.map((j) => j.body)].filter((t): t is string => !!t).filter((t) => screenText(t).some((h) => h.category !== "injury"));
    expect(flagged).toEqual([]);
  });

  it("is deterministic: building it twice gives the same rows", () => {
    const again = buildHonestData({ coachId: COACH_ID, today: TODAY, clients: Object.fromEntries(DEMO_CLIENTS.map((c) => [c.slug, { clientId: clientId(c.slug), profileId: profileId(c.slug), archetype: c.archetype, startDate: addDays(TODAY, -c.startDaysAgo) }])) });
    expect(JSON.stringify(again)).toBe(JSON.stringify(data));
  });
});
