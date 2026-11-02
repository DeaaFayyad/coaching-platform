import { describe, expect, it } from "vitest";
import { DEMO_CLIENTS } from "../../scripts/seed/identity";
import { weekdaysFor } from "../../scripts/seed/training";
import { loadRiskInput, loadRiskInputs, RISK_BATCH_SIZE, scoreMany } from "../../src/lib/data/risk";
import { scoreClient } from "../../src/lib/risk/score";
import { fakeDb } from "../../src/test/fake-db";
import { seedRiskFixture } from "./risk-fixture";

const TODAY = "2026-11-04";
const TZ = "Australia/Sydney";

/** The seed's rows, laid out the way the database holds them, behind the fake client. */
function seededDb(maxRows?: number) {
  const f = seedRiskFixture(TODAY);
  const clients = DEMO_CLIENTS.map((c) => ({ id: f.identity.clients[c.slug].clientId, start_date: f.identity.clients[c.slug].startDate, goal_type: c.goalType }));
  const entries = f.nutrition.clients.flatMap((c) => c.entries);
  const tables = {
    check_ins: f.checkins.checkIns,
    daily_logs: [],
    nutrition_targets: f.nutrition.clients.flatMap((c) => c.targets),
    programs: DEMO_CLIENTS.map((c) => ({ client_id: f.identity.clients[c.slug].clientId, schedule_weekdays: weekdaysFor(c.slug), status: "active" })),
    workout_sessions: [],
    body_metrics: f.nutrition.clients.flatMap((c) => c.metrics),
    messages: f.checkins.messages,
    check_in_answers: [],
  };
  const rpcs = {
    // What public.nutrition_day_totals returns: one row per client per day (tested against the real SQL in tests/rls).
    nutrition_day_totals: (a: Record<string, unknown>) => {
      const ids = a.p_client_ids as string[];
      const byKey = new Map<string, { client_id: string; log_date: string; entry_count: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number }>();
      for (const e of entries) {
        if (!ids.includes(e.client_id) || e.log_date < (a.p_from as string) || e.log_date > (a.p_to as string)) continue;
        const k = `${e.client_id}|${e.log_date}`;
        const t = byKey.get(k) ?? { client_id: e.client_id, log_date: e.log_date, entry_count: 0, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
        t.entry_count += 1;
        t.kcal += Number(e.kcal);
        t.protein_g += Number(e.protein_g ?? 0);
        t.carbs_g += Number(e.carbs_g ?? 0);
        t.fat_g += Number(e.fat_g ?? 0);
        byKey.set(k, t);
      }
      return [...byKey.values()];
    },
  };
  return { f, clients, ...fakeDb(tables as never, { maxRows, rpcs }) };
}

describe("the batched risk loader", () => {
  it("gives every client the same input as working it out from the seed rows one client at a time", async () => {
    const { f, clients, db } = seededDb();
    const inputs = await loadRiskInputs(db, clients, TODAY, TZ);
    for (const c of DEMO_CLIENTS) {
      const got = inputs.get(f.identity.clients[c.slug].clientId)!;
      const want = f.expected[c.slug];
      expect(got.checkIns.sort((a, b) => a.dueOn.localeCompare(b.dueOn)), `${c.slug} check-ins`).toEqual([...want.checkIns].sort((a, b) => a.dueOn.localeCompare(b.dueOn)));
      expect(got.foodDays, `${c.slug} food days`).toEqual(want.foodDays);
      expect(got.weights, `${c.slug} weights`).toEqual(want.weights);
      expect(got.lastClientMessageOn, `${c.slug} last message`).toBe(want.lastClientMessageOn);
      expect(got.clientSince).toBe(want.clientSince);
    }
  });

  it("scores the same whether a client is loaded alone or with the whole roster", async () => {
    const { f, clients, db } = seededDb();
    const roster = await loadRiskInputs(db, clients, TODAY, TZ);
    for (const c of DEMO_CLIENTS) {
      const id = f.identity.clients[c.slug].clientId;
      const alone = await loadRiskInput(db, clients.find((x) => x.id === id)!, TODAY, TZ);
      expect(scoreClient(alone).score, c.slug).toBe(scoreClient(roster.get(id)!).score);
    }
  });

  it("asks for the same ten things whether it's scoring 1 client or 8, instead of ten per client", async () => {
    const one = seededDb();
    await loadRiskInputs(one.db, one.clients.slice(0, 1), TODAY, TZ);
    const all = seededDb();
    await loadRiskInputs(all.db, all.clients, TODAY, TZ);
    expect(one.requests).toHaveLength(10);
    expect(all.requests).toHaveLength(10);
  });

  it("scores and stores a roster in a handful of requests, one write per batch", async () => {
    const s = seededDb();
    const saved = await scoreMany(s.db, s.clients.map((client) => ({ coachId: "coach-1", client })), TODAY, TZ);
    expect(saved).toHaveLength(8);
    expect(s.requests.filter((r) => r.op === "upsert")).toHaveLength(1);
    expect(s.requests.length).toBeLessThanOrEqual(11);
    expect(s.written.risk_scores).toHaveLength(8);
    expect(RISK_BATCH_SIZE).toBeGreaterThanOrEqual(8);
  });

  it("produces the same answer when the API cuts every response at 1,000 rows, because no response is anywhere near that big", async () => {
    const generous = seededDb(1_000_000);
    const capped = seededDb(1000);
    const a = await loadRiskInputs(generous.db, generous.clients, TODAY, TZ);
    const b = await loadRiskInputs(capped.db, capped.clients, TODAY, TZ);
    for (const c of generous.clients) expect(scoreClient(b.get(c.id)!).score).toBe(scoreClient(a.get(c.id)!).score);
  });

  it("the old way, reading every food entry, would have been cut off at 1,000 rows for this roster", () => {
    const { f } = seededDb();
    const entriesInTwoWeeks = f.nutrition.clients.flatMap((c) => c.entries).filter((e) => e.log_date >= "2026-10-21").length;
    expect(entriesInTwoWeeks).toBeGreaterThan(1000);
  });
});
