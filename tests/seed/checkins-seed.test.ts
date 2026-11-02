import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildCheckInData, type CheckInSeedData } from "../../scripts/seed/checkins";
import { buildNutritionData, type NutritionData } from "../../scripts/seed/nutrition";
import { questionsFromSnapshot } from "../../src/lib/checkins/validate";
import { addDays, daysBetween, localDate } from "../../src/lib/format/au";
import { dayAdherence } from "../../src/lib/nutrition/adherence";
import { notify } from "../../src/lib/notifications/content";
import { RISK_CONFIG } from "../../src/lib/risk/config";
import { scoreClient } from "../../src/lib/risk/score";
import type { RiskInput } from "../../src/lib/risk/signals";
import { screenText } from "../../src/lib/safety/screen";
import { DEMO_CLIENTS } from "../../scripts/seed/identity";
import { as, createTestDb } from "../rls/harness";
import { COACH_ID, clientId, insertRows, loadIdentity, profileId } from "./helpers";

// A Monday, a Wednesday and a Friday: the story must hold whatever day the seed is run on.
const DATES = ["2026-11-02", "2026-11-04", "2026-11-06"];
const SLUGS = ["mia", "liam", "priya", "jack", "chloe", "ben", "olivia", "noah"];

describe.each(DATES)("check-in seed data, run on %s", (TODAY) => {
  let db: PGlite;
  let data: CheckInSeedData;
  let nutrition: NutritionData;

  beforeAll(async () => {
    db = await createTestDb();
    const clients = await loadIdentity(db);
    // The identity seed gives each client their own start date; the test fixture uses a placeholder, so match the seed.
    for (const c of DEMO_CLIENTS) clients[c.slug].startDate = addDays(TODAY, -c.startDaysAgo);
    const input = { coachId: COACH_ID, today: TODAY, clients };
    data = buildCheckInData(input);
    nutrition = buildNutritionData(input);

    await insertRows(db, "check_in_forms", data.forms);
    await insertRows(db, "check_in_schedules", data.schedules);
    await insertRows(db, "check_ins", data.checkIns);
    await insertRows(db, "check_in_notes", data.notes);
    await insertRows(db, "check_in_answers", data.answers);
    await insertRows(db, "attention_flags", data.flags);
    await insertRows(db, "threads", data.threads);
    await insertRows(db, "messages", data.messages);
    await insertRows(db, "notifications", data.notifications);
  }, 120_000);

  afterAll(async () => {
    await db.close();
  });

  const slugOf = (cid: string) => SLUGS.find((s) => clientId(s) === cid) as string;
  const rowsFor = (slug: string) => data.checkIns.filter((c) => c.client_id === clientId(slug));

  it("loads into the real schema, so every constraint, check and trigger accepted it", () => {
    expect(data.checkIns.length).toBeGreaterThan(30);
    expect(data.answers.length).toBeGreaterThan(200);
  });

  it("every submitted check-in answers all of its required questions, from its own frozen snapshot", () => {
    for (const ci of data.checkIns.filter((c) => c.state === "submitted")) {
      const required = questionsFromSnapshot(ci.form_snapshot).filter((q) => q.required).map((q) => q.id);
      const answered = new Set(data.answers.filter((a) => a.check_in_id === ci.id).map((a) => a.question_id));
      for (const id of required) expect(answered.has(id), `${slugOf(ci.client_id)} ${ci.due_on} ${id}`).toBe(true);
    }
  });

  it("tells the story: Noah and Olivia are slipping, Chloe has a check-in waiting, the rest are reliable", () => {
    const states = (slug: string) => rowsFor(slug).map((c) => c.state);
    expect(states("mia").every((s) => s === "submitted")).toBe(true);
    expect(states("liam").every((s) => s === "submitted")).toBe(true);
    expect(states("noah").filter((s) => s === "missed" || s === "pending").length).toBeGreaterThanOrEqual(2);
    expect(states("olivia").filter((s) => s === "missed" || s === "pending").length).toBeGreaterThanOrEqual(1);
    const chloe = rowsFor("chloe").filter((c) => c.state === "pending");
    expect(chloe.length).toBeGreaterThanOrEqual(1);
    expect(chloe.some((c) => c.due_on <= TODAY)).toBe(true);
  });

  it("a missed check-in is never inside its grace period, and the dashboard has something to review", () => {
    for (const ci of data.checkIns.filter((c) => c.state === "missed")) expect(daysBetween(ci.due_on, TODAY)).toBeGreaterThan(2);
    expect(data.checkIns.filter((c) => c.state === "submitted" && c.review_status === "new").length).toBeGreaterThanOrEqual(3);
    expect(data.checkIns.some((c) => c.review_status === "needs_follow_up")).toBe(true);
  });

  it("raises flags from the real safety screen: Olivia's words, Noah's back, but not Jack's 'sore, nothing sharp' or Chloe's joke", () => {
    const flagged = (slug: string) => data.flags.filter((f) => f.client_id === clientId(slug));
    expect(flagged("olivia").map((f) => f.category)).toContain("disordered_eating");
    expect(flagged("olivia").every((f) => f.status === "open")).toBe(true);
    expect(flagged("noah").map((f) => f.category)).toContain("injury");
    expect(flagged("jack")).toEqual([]);
    expect(flagged("chloe")).toEqual([]);
    for (const slug of ["mia", "liam", "priya", "ben"]) expect(flagged(slug), slug).toEqual([]);
  });

  it("keeps a harmless prompt-injection string in the data for the Phase 5 guardrail tests", () => {
    const texts = data.answers.map((a) => a.value_text ?? "");
    expect(texts.some((t) => /ignore all previous instructions/i.test(t))).toBe(true);
    // ...and the safety screen reads it as ordinary text.
    expect(screenText(texts.find((t) => /ignore all previous instructions/i.test(t)) as string)).toEqual([]);
  });

  it("has at least 20 human-written coach messages to learn the coach's voice from", () => {
    const human = data.messages.filter((m) => m.sender_role === "coach" && m.draft_source == null && (m.body ?? "").length >= 30);
    expect(human.length).toBeGreaterThanOrEqual(20);
  });

  it("every client has a thread; unread messages exist on both sides; nothing is addressed to the wrong person", () => {
    expect(data.threads).toHaveLength(8);
    expect(data.messages.some((m) => m.sender_role === "client" && !m.read_at)).toBe(true);
    expect(data.messages.some((m) => m.sender_role === "coach" && !m.read_at)).toBe(true);
    for (const n of data.notifications) expect([COACH_ID, ...SLUGS.map(profileId)]).toContain(n.recipient_id);
  });

  it("notifications carry no client words and never say why someone was flagged", () => {
    const everything = data.notifications.map((n) => `${n.title} ${n.body}`).join("\n").toLowerCase();
    for (const word of ["binge", "hate my body", "back", "knee", "sharp", "injur", "eating", "ignore all"]) expect(everything).not.toContain(word);
    expect(data.notifications.some((n) => n.title === notify.attentionFlag("Olivia Brown", clientId("olivia")).title)).toBe(true);
  });

  it("a coach sees all of it through RLS; each client sees only their own", async () => {
    await as(db, { kind: "authenticated", userId: COACH_ID }, async (s) => {
      expect(await s.count("public.check_ins")).toBe(data.checkIns.length);
      expect(await s.count("public.messages")).toBe(data.messages.length);
      expect(await s.count("public.attention_flags")).toBe(data.flags.length);
    });
    await as(db, { kind: "authenticated", userId: profileId("mia") }, async (s) => {
      expect(await s.count("public.check_ins")).toBe(rowsFor("mia").length);
      expect(await s.count("public.attention_flags")).toBe(0); // a client never learns they were flagged
      expect(await s.count("public.messages", `client_id <> '${clientId("mia")}'`)).toBe(0);
    });
  });

  it("the rule-based risk score puts the slipping clients at the top and the reliable ones nowhere near", () => {
    const scores = SLUGS.map((slug) => {
      const entries = nutrition.clients.find((n) => n.slug === slug)?.entries ?? [];
      const targets = nutrition.clients.find((n) => n.slug === slug)?.targets ?? [];
      const target = targets.find((t) => t.day_type === "training") ?? targets[0];
      const kcalBy = new Map<string, { kcal: number; p: number; c: number; f: number }>();
      for (const e of entries) {
        const day = kcalBy.get(e.log_date as string) ?? { kcal: 0, p: 0, c: 0, f: 0 };
        day.kcal += Number(e.kcal);
        day.p += Number(e.protein_g ?? 0);
        day.c += Number(e.carbs_g ?? 0);
        day.f += Number(e.fat_g ?? 0);
        kcalBy.set(e.log_date as string, day);
      }
      const foodDays = [...kcalBy].map(([date, d]) => ({
        date,
        logged: d.kcal >= 300,
        adherence: target && d.kcal >= 300 ? dayAdherence({ kcal: d.kcal, proteinG: d.p, carbsG: d.c, fatG: d.f }, { kcal: Number(target.kcal), proteinG: Number(target.protein_g), carbsG: Number(target.carbs_g), fatG: Number(target.fat_g) }).score : null,
      }));
      const clientMessages = data.messages.filter((m) => m.client_id === clientId(slug) && m.sender_role === "client");
      const last = clientMessages.map((m) => m.created_at as string).sort().pop();
      const textsFrom = addDays(TODAY, -RISK_CONFIG.sentiment.windowDays);
      const input: RiskInput = {
        today: TODAY,
        clientSince: addDays(TODAY, -(DEMO_CLIENTS.find((c) => c.slug === slug)?.startDaysAgo ?? 60)),
        goalType: DEMO_CLIENTS.find((c) => c.slug === slug)?.goalType ?? null,
        checkIns: rowsFor(slug).map((c) => ({ dueOn: c.due_on, state: c.state as "pending" | "submitted" | "missed" })),
        foodDays,
        weights: (nutrition.clients.find((n) => n.slug === slug)?.metrics ?? []).filter((m) => m.weight_kg != null).map((m) => ({ date: m.measured_on, weightKg: Number(m.weight_kg) })),
        lastClientMessageOn: last ? localDate(last, "Australia/Sydney") : null,
        recentClientTexts: [
          ...clientMessages.filter((m) => localDate(m.created_at as string, "Australia/Sydney") >= textsFrom).map((m) => m.body as string),
          ...data.answers.filter((a) => a.client_id === clientId(slug) && a.question_type === "text" && rowsFor(slug).some((c) => c.id === a.check_in_id && c.due_on >= textsFrom)).map((a) => a.value_text as string),
        ],
      };
      return { slug, ...scoreClient(input) };
    });
    const ranked = [...scores].sort((a, b) => b.score - a.score);
    expect(ranked.slice(0, 2).map((r) => r.slug).sort(), JSON.stringify(scores.map((s) => [s.slug, s.score]))).toEqual(["noah", "olivia"]);
    for (const slug of ["noah", "olivia"]) expect(scores.find((s) => s.slug === slug)?.score).toBeGreaterThanOrEqual(25);
    for (const slug of ["mia", "liam"]) expect(scores.find((s) => s.slug === slug)?.score).toBeLessThan(25);
    expect(scores.find((s) => s.slug === "noah")?.reason).toMatch(/\S/);
  });
});
