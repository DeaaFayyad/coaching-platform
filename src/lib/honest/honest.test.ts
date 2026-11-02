import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_QUESTIONS } from "@/lib/checkins/defaults";
import { journalSchema, quickLogSchema } from "@/lib/validation/honest";
import { JOURNAL_THEMES, LOG_REASONS, LOG_STATES, MAX_JOURNAL, MAX_QUICK_NOTE, sealingExplanation } from "./constants";
import { shouldNudge } from "./nudge";
import { canStillEdit, isReleased } from "./release";
import { gaveSpecifics, prefillAnswers } from "./specifics";
import { weekSummaryLines } from "./week-summary";

const sql = readFileSync("supabase/migrations/20261109000200_honest_checkins.sql", "utf8");
const listIn = (re: RegExp) => [...(sql.match(re)?.[1] ?? "").matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);

describe("the fixed lists match the database", () => {
  it("states, reasons and themes are exactly what the CHECK constraints allow", () => {
    expect(listIn(/training text check \(training in \(([^)]*)\)/)).toEqual([...LOG_STATES]);
    expect(listIn(/reasons <@ array\[([^\]]*)\]/)).toEqual([...LOG_REASONS]);
    expect(listIn(/themes <@ array\[([^\]]*)\]/)).toEqual([...JOURNAL_THEMES]);
  });

  it("the length limits match", () => {
    expect(sql).toContain(`char_length(note) <= ${MAX_QUICK_NOTE}`);
    expect(sql).toContain(`char_length(body) between 1 and ${MAX_JOURNAL}`);
  });
});

describe("quick log input", () => {
  const ok = { log_date: "2026-11-04", training: "off", nutrition: null, reasons: ["stress", "poor_sleep"], note: "Rough day", visibility: "private" } as const;

  it("accepts a normal log and defaults to sharing with the coach", () => {
    expect(quickLogSchema.parse(ok).visibility).toBe("private");
    const minimal = quickLogSchema.parse({ log_date: "2026-11-04", nutrition: "on_plan" });
    expect(minimal).toMatchObject({ visibility: "coach", reasons: [] });
  });

  it("needs at least one of training or food, and refuses unknown reasons, long notes and bad dates", () => {
    expect(quickLogSchema.safeParse({ log_date: "2026-11-04" }).success).toBe(false);
    expect(quickLogSchema.safeParse({ ...ok, reasons: ["because"] }).success).toBe(false);
    expect(quickLogSchema.safeParse({ ...ok, note: "x".repeat(MAX_QUICK_NOTE + 1) }).success).toBe(false);
    expect(quickLogSchema.safeParse({ ...ok, log_date: "04/11/2026" }).success).toBe(false);
    expect(quickLogSchema.safeParse({ ...ok, visibility: "everyone" }).success).toBe(false);
  });
});

describe("journal input", () => {
  it("needs words, caps the length and the number of themes", () => {
    expect(journalSchema.safeParse({ body: "   " }).success).toBe(false);
    expect(journalSchema.safeParse({ body: "x".repeat(MAX_JOURNAL + 1) }).success).toBe(false);
    expect(journalSchema.safeParse({ body: "hi", themes: ["sleep", "stress", "injury", "motivation", "travel"] }).success).toBe(false);
    expect(journalSchema.parse({ body: " Slept badly " })).toMatchObject({ body: "Slept badly", visibility: "coach", themes: [] });
  });
});

describe("did the check-in say anything specific?", () => {
  it("counts a sentence about what happened, not 'nothing' or 'all good'", () => {
    expect(gaveSpecifics([{ value_text: "Skipped Thursday's session because of a work deadline and ate takeaway Friday." }])).toBe(true);
    expect(gaveSpecifics([{ value_text: "All good, thanks, nothing to add really" }])).toBe(false);
    expect(gaveSpecifics([{ value_text: "None" }, { value_text: null }, { value_text: "" }])).toBe(false);
    expect(gaveSpecifics([{ value_text: "ok" }, { value_text: "Knee was sore on the squat day, eased off by Friday" }])).toBe(true);
    expect(gaveSpecifics([])).toBe(false);
  });
});

describe("the starter check-in asks something specific", () => {
  it("has a question about meals, days or sessions that didn't go to plan, and stays within the suggested length", () => {
    const specific = DEFAULT_QUESTIONS.find((q) => /didn't go to plan/i.test(q.label + q.help));
    expect(specific?.type).toBe("text");
    expect(DEFAULT_QUESTIONS.length).toBeLessThanOrEqual(8);
  });
});

describe("pre-filling a check-in", () => {
  it("fills the weight question from this week's weigh-in and nothing else", () => {
    const filled = prefillAnswers(DEFAULT_QUESTIONS, { latestWeightKg: 77.4 });
    expect(Object.keys(filled)).toEqual(["weight"]);
    expect(filled.weight.value_number).toBe(77.4);
    expect(prefillAnswers(DEFAULT_QUESTIONS, { latestWeightKg: null })).toEqual({});
  });
});

describe("the week at the top of a check-in", () => {
  const base = { sessionsDone: 3, sessionsPlanned: 4, foodDaysLogged: 5, daysSoFar: 7, weightAverageKg: 77.04, quickLogs: [] };

  it("reads the week back in plain facts", () => {
    const lines = weekSummaryLines(base);
    expect(lines).toContain("Training: 3 of 4 planned sessions so far.");
    expect(lines).toContain("Food: logged on 5 of 7 days.");
    expect(lines).toContain("Weight: 7-day average 77.0 kg.");
  });

  it("names the off days the client marked, with their reasons, and points to the question that lets them explain", () => {
    const lines = weekSummaryLines({
      ...base,
      quickLogs: [
        { date: "2026-11-03", training: "mostly", nutrition: "off", reasons: ["social_event"] },
        { date: "2026-11-06", training: "off", nutrition: "on_plan", reasons: ["stress", "social_event"] },
        { date: "2026-11-07", training: "on_plan", nutrition: "on_plan", reasons: [] },
      ],
    });
    const text = lines.join(" ");
    expect(text).toContain("You marked Tuesday and Friday as off days (social event and stress).");
    expect(text).toContain("if you'd like to say what happened");
  });

  it("never scolds: no negative words anywhere, even for a quiet week with off days", () => {
    const lines = weekSummaryLines({ sessionsDone: 0, sessionsPlanned: 4, foodDaysLogged: 1, daysSoFar: 7, weightAverageKg: null, quickLogs: [{ date: "2026-11-03", training: "off", nutrition: "off", reasons: ["stress"] }] });
    expect(lines.join(" ")).not.toMatch(/miss|fail|behind|lazy|bad|poor|worse|should|only|just|slip|cheat|broke|lost/i);
  });

  it("says nothing it does not know", () => {
    expect(weekSummaryLines({ sessionsDone: 0, sessionsPlanned: 0, foodDaysLogged: 0, daysSoFar: 0, weightAverageKg: null, quickLogs: [] })).toEqual([]);
  });
});

describe("explaining the seal", () => {
  it("is honest about both settings", () => {
    expect(sealingExplanation("at_check_in")).toMatch(/once you send your check-in/);
    expect(sealingExplanation("immediately")).toMatch(/as soon as you write/);
  });
});

describe("when has the coach been able to read an entry? (mirrors app.journal_released)", () => {
  const tz = "Australia/Sydney";
  const written = "2026-11-03T09:00:00Z"; // Tuesday evening in Sydney (20:00)
  const base = { createdAt: written, mode: "at_check_in" as const, today: "2026-11-04", timeZone: tz };

  it("is sealed until the check-in due on or after that day is sent or comes due", () => {
    expect(isReleased({ ...base, checkIns: [] })).toBe(false);
    expect(isReleased({ ...base, checkIns: [{ dueOn: "2026-11-08", state: "pending" }] })).toBe(false); // due Sunday, not yet
    expect(isReleased({ ...base, checkIns: [{ dueOn: "2026-11-08", state: "submitted" }] })).toBe(true); // sent early
    expect(isReleased({ ...base, today: "2026-11-08", checkIns: [{ dueOn: "2026-11-08", state: "pending" }] })).toBe(true); // came due
  });

  it("is not released by a check-in from before the entry was written", () => {
    expect(isReleased({ ...base, checkIns: [{ dueOn: "2026-11-01", state: "submitted" }] })).toBe(false);
  });

  it("uses the entry's day where the client is, not UTC", () => {
    // 23:30 UTC on the 3rd is already the 4th in Sydney, so a check-in due on the 3rd does not cover it.
    expect(isReleased({ ...base, createdAt: "2026-11-03T23:30:00Z", checkIns: [{ dueOn: "2026-11-03", state: "submitted" }] })).toBe(false);
  });

  it("is open at once when the coach chose that", () => {
    expect(isReleased({ ...base, mode: "immediately", checkIns: [] })).toBe(true);
  });

  it("can be edited while sealed, and for 15 minutes after release", () => {
    const now = new Date("2026-11-03T09:10:00Z");
    expect(canStillEdit({ createdAt: written, now, released: false })).toBe(true);
    expect(canStillEdit({ createdAt: written, now, released: true })).toBe(true);
    expect(canStillEdit({ createdAt: written, now: new Date("2026-11-03T09:16:00Z"), released: true })).toBe(false);
  });
});

describe("the evening nudge", () => {
  // 08:30 UTC is 19:30 in Sydney (AEDT, UTC+11).
  const at = (iso: string) => new Date(iso);
  const base = { timeZone: "Australia/Sydney", preferredTime: "19:30", enabled: true, loggedToday: false, nudgedToday: false };

  it("fires in the hour that starts at the chosen time, in the client's own timezone, and not before", () => {
    expect(shouldNudge({ ...base, now: at("2026-11-03T08:05:00Z") })).toBe(false); // 19:05 in Sydney: too early
    expect(shouldNudge({ ...base, now: at("2026-11-03T08:30:00Z") })).toBe(true); // 19:30
    expect(shouldNudge({ ...base, now: at("2026-11-03T09:10:00Z") })).toBe(true); // 20:10: an hourly run just after the chosen time
    expect(shouldNudge({ ...base, now: at("2026-11-03T09:31:00Z") })).toBe(false); // 20:31: the window has passed
  });

  it("follows daylight saving: the same chosen time is a different UTC hour in winter", () => {
    expect(shouldNudge({ ...base, now: at("2026-06-03T09:35:00Z") })).toBe(true); // AEST, UTC+10: 19:35
    expect(shouldNudge({ ...base, now: at("2026-06-03T08:35:00Z") })).toBe(false); // 18:35
  });

  it("works for another timezone", () => {
    expect(shouldNudge({ ...base, timeZone: "Australia/Perth", now: at("2026-11-03T11:40:00Z") })).toBe(true); // UTC+8: 19:40
  });

  it("never fires for someone who turned it off, already logged, or was already nudged today", () => {
    const now = at("2026-11-03T08:40:00Z");
    expect(shouldNudge({ ...base, now, enabled: false })).toBe(false);
    expect(shouldNudge({ ...base, now, loggedToday: true })).toBe(false);
    expect(shouldNudge({ ...base, now, nudgedToday: true })).toBe(false);
  });
});

describe("private entries leave no trace the coach can see", () => {
  const src = readFileSync("src/lib/actions/honest.ts", "utf8");

  it("records no analytics event for a note or quick log unless it was shared (the coach can read events about their clients)", () => {
    for (const name of ["quick_log_completed", "journal_entry_created"]) {
      const lines = src.split("\n").filter((l) => l.includes(`recordEvent("${name}"`));
      expect(lines.length, name).toBeGreaterThan(0);
      for (const l of lines) expect(l, name).toMatch(/visibility === "coach"/);
    }
  });

  it("never puts note text or a visibility flag in an event's details", () => {
    for (const m of src.matchAll(/recordEvent\([^)]*\)/g)) expect(m[0]).not.toMatch(/body|note|text|private/);
  });
});
