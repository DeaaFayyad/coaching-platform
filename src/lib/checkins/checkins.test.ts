import { describe, expect, it } from "vitest";
import { DEFAULT_QUESTIONS } from "./defaults";
import { parseNumberText, sanitiseNumberText } from "./number-input";
import { CATCH_UP_DAYS, GRACE_DAYS, dueDatesToCreate, isOverdue, needsReminder, nextDueOn } from "./schedule";
import { buildTrends } from "./trends";
import type { Question } from "./types";
import { formQuestionsSchema, questionsFromSnapshot, saveFormSchema, submitCheckInSchema, validateAnswers } from "./validate";

const scale: Question = { id: "energy", type: "scale", label: "Energy", required: true, help: "", config: { min: 1, max: 10 } };
const weight: Question = { id: "weight", type: "number", label: "Weight", required: false, help: "", config: { linked_metric: "weight_kg" } };
const notes: Question = { id: "notes", type: "text", label: "Notes", required: false, help: "", config: {} };
const yn: Question = { id: "ok", type: "yes_no", label: "OK?", required: true, help: "", config: {} };
const photo: Question = { id: "pic", type: "photo", label: "Photo", required: false, help: "", config: {} };
const PHOTO_ID = "00000000-0000-4000-8000-000000000801";

describe("default form", () => {
  it("is itself a valid form with a linked weight question and an injury/pain prompt", () => {
    expect(formQuestionsSchema.safeParse(DEFAULT_QUESTIONS).success).toBe(true);
    expect(DEFAULT_QUESTIONS.find((q) => q.config.linked_metric === "weight_kg")).toBeDefined();
    expect(DEFAULT_QUESTIONS.some((q) => /pain|injur/i.test(q.label))).toBe(true);
  });

  it("stays short enough to finish in a few minutes", () => {
    expect(DEFAULT_QUESTIONS.length).toBeLessThanOrEqual(12);
    expect(DEFAULT_QUESTIONS.filter((q) => q.required).length).toBeLessThanOrEqual(5);
  });
});

describe("form validation", () => {
  it("rejects duplicate ids, two questions feeding the same metric, and a linked metric on a non-number", () => {
    expect(formQuestionsSchema.safeParse([scale, { ...scale }]).success).toBe(false);
    expect(formQuestionsSchema.safeParse([weight, { ...weight, id: "weight2" }]).success).toBe(false);
    expect(formQuestionsSchema.safeParse([{ ...notes, config: { linked_metric: "weight_kg" } }]).success).toBe(false);
  });

  it("rejects a backwards scale, unknown config keys, bad ids and oversized forms", () => {
    expect(formQuestionsSchema.safeParse([{ ...scale, config: { min: 5, max: 3 } }]).success).toBe(false);
    expect(formQuestionsSchema.safeParse([{ ...scale, config: { min: 1, max: 11 } }]).success, "scales stop at 10").toBe(false);
    expect(formQuestionsSchema.safeParse([{ ...weight, config: { min: 10, max: 5 } }]).success).toBe(false);
    expect(formQuestionsSchema.safeParse([{ ...scale, config: { sql: "x" } }]).success).toBe(false);
    expect(formQuestionsSchema.safeParse([{ ...scale, id: "has space" }]).success).toBe(false);
    const many = Array.from({ length: 31 }, (_, i) => ({ ...notes, id: `q${i}` }));
    expect(formQuestionsSchema.safeParse(many).success).toBe(false);
  });

  it("saveFormSchema needs a name; an empty id means 'new'", () => {
    expect(saveFormSchema.safeParse({ name: "", description: "", questions: [] }).success).toBe(false);
    const ok = saveFormSchema.safeParse({ id: "", name: "Fortnightly", description: "", questions: [notes] });
    expect(ok.success).toBe(true);
    expect(ok.success && ok.data.id).toBeUndefined();
  });
});

describe("validateAnswers", () => {
  const qs = [scale, weight, notes, yn, photo];

  it("accepts a complete submission and drops blank optional answers", () => {
    const r = validateAnswers(qs, [
      { question_id: "energy", value_number: 7 },
      { question_id: "weight", value_number: null },
      { question_id: "notes", value_text: "   " },
      { question_id: "ok", value_bool: false },
    ]);
    expect(r.ok).toBe(true);
    expect(r.answers.map((a) => a.question_id)).toEqual(["energy", "ok"]);
  });

  it("flags missing required answers", () => {
    const r = validateAnswers(qs, []);
    expect(Object.keys(r.errors).sort()).toEqual(["energy", "ok"]);
  });

  it("holds scale answers to whole numbers inside the scale", () => {
    for (const bad of [0, 11, 5.5, -1]) expect(validateAnswers([scale, { ...yn, required: false }], [{ question_id: "energy", value_number: bad }]).errors.energy, `${bad}`).toBeDefined();
    expect(validateAnswers([scale], [{ question_id: "energy", value_number: 10 }]).ok).toBe(true);
  });

  it("holds linked metrics to the same range the database enforces", () => {
    expect(validateAnswers([weight], [{ question_id: "weight", value_number: 5 }]).errors.weight).toMatch(/between 20 and 400/);
    expect(validateAnswers([weight], [{ question_id: "weight", value_number: 81.4 }]).ok).toBe(true);
  });

  it("rejects answers to questions this check-in never asked (the snapshot is the authority)", () => {
    const r = validateAnswers([scale], [{ question_id: "energy", value_number: 5 }, { question_id: "injected", value_text: "hi" }]);
    expect(r.ok).toBe(false);
    expect(r.errors.injected).toBeDefined();
  });

  it("trims text and requires a photo id for photo answers", () => {
    expect(validateAnswers([notes], [{ question_id: "notes", value_text: "  fine  " }]).answers[0].value_text).toBe("fine");
    expect(validateAnswers([photo], [{ question_id: "pic", photo_id: PHOTO_ID }]).ok).toBe(true);
    expect(validateAnswers([{ ...photo, required: true }], []).ok).toBe(false);
  });

  it("answers carrying several value types are cleaned down to the one the question wants", () => {
    const r = validateAnswers([scale], [{ question_id: "energy", value_number: 4, value_text: "ignore me", value_bool: true }]);
    expect(r.answers).toEqual([{ question_id: "energy", value_number: 4 }]);
  });

  it("the submit schema rejects non-finite numbers, unknown keys and absurd payloads", () => {
    const id = "00000000-0000-4000-8000-000000000921";
    expect(submitCheckInSchema.safeParse({ check_in_id: id, answers: [{ question_id: "a", value_number: Infinity }] }).success).toBe(false);
    expect(submitCheckInSchema.safeParse({ check_in_id: id, answers: [{ question_id: "a", is_admin: true }] }).success).toBe(false);
    expect(submitCheckInSchema.safeParse({ check_in_id: id, answers: [{ question_id: "a", value_text: "x".repeat(2001) }] }).success).toBe(false);
    expect(submitCheckInSchema.safeParse({ check_in_id: "nope", answers: [] }).success).toBe(false);
  });
});

describe("questionsFromSnapshot", () => {
  it("reads a good snapshot and degrades to no questions for garbage", () => {
    expect(questionsFromSnapshot({ name: "x", questions: [scale] })).toHaveLength(1);
    expect(questionsFromSnapshot({ questions: "nope" })).toEqual([]);
    expect(questionsFromSnapshot(null)).toEqual([]);
  });
});

describe("schedule", () => {
  // 2026-11-02 is a Monday.
  it("creates the due date for today and any recently skipped one, never before the schedule existed", () => {
    expect(dueDatesToCreate(0, "2026-11-02", "2026-10-01")).toEqual(["2026-11-02"]);
    expect(dueDatesToCreate(0, "2026-11-03", "2026-10-01")).toEqual(["2026-11-02"]); // job missed Monday
    expect(dueDatesToCreate(0, "2026-11-04", "2026-10-01")).toEqual(["2026-11-02"]);
    expect(dueDatesToCreate(0, "2026-11-05", "2026-10-01")).toEqual([]); // beyond the catch-up window
    expect(dueDatesToCreate(0, "2026-11-03", "2026-11-03")).toEqual([]); // schedule created after Monday
    expect(CATCH_UP_DAYS).toBeLessThanOrEqual(GRACE_DAYS);
  });

  it("flags overdue only after the grace period", () => {
    expect(isOverdue("2026-11-02", "2026-11-04")).toBe(false);
    expect(isOverdue("2026-11-02", "2026-11-05")).toBe(true);
  });

  it("sends one reminder, the day after", () => {
    expect([0, 1, 2, 3].map((n) => needsReminder("2026-11-02", `2026-11-0${2 + n}`))).toEqual([false, true, false, false]);
  });

  it("finds the next due date", () => {
    expect(nextDueOn(0, "2026-11-02")).toBe("2026-11-02");
    expect(nextDueOn(0, "2026-11-03")).toBe("2026-11-09");
    expect(nextDueOn(6, "2026-11-02")).toBe("2026-11-08");
  });
});

describe("buildTrends", () => {
  const a = (questionId: string, valueNumber: number | null, type = "scale", label = questionId) => ({ questionId, label, type, valueNumber });

  it("joins history by question, oldest first, with delta and baseline", () => {
    const t = buildTrends([
      { dueOn: "2026-10-26", answers: [a("energy", 8)] },
      { dueOn: "2026-10-12", answers: [a("energy", 6)] },
      { dueOn: "2026-11-02", answers: [a("energy", 5)] },
    ]);
    expect(t).toHaveLength(1);
    expect(t[0].points.map((p) => p.value)).toEqual([6, 8, 5]);
    expect(t[0]).toMatchObject({ latest: 5, delta: -3, baseline: 7 });
  });

  it("ignores text answers and blanks, and reports no delta for a first answer", () => {
    const t = buildTrends([{ dueOn: "2026-11-02", answers: [a("n", null), a("t", 3, "text"), a("weight", 80.2, "number")] }]);
    expect(t.map((x) => x.questionId)).toEqual(["weight"]);
    expect(t[0].delta).toBeNull();
    expect(t[0].baseline).toBeNull();
  });

  it("keeps only the most recent points", () => {
    const history = Array.from({ length: 12 }, (_, i) => ({ dueOn: `2026-0${1 + Math.floor(i / 4)}-${String(1 + (i % 4) * 7).padStart(2, "0")}`, answers: [a("energy", i)] }));
    expect(buildTrends(history, 6)[0].points).toHaveLength(6);
  });
});

describe("free-typed number fields", () => {
  it("keep the text as typed, one keystroke at a time (regression: '81.4' once became '814')", () => {
    let text = "";
    const seen: string[] = [];
    for (const ch of ["8", "1", ".", "4"]) {
      text = sanitiseNumberText(text + ch);
      seen.push(text);
    }
    expect(seen).toEqual(["8", "81", "81.", "81.4"]);
    expect(parseNumberText(text)).toBe(81.4);
  });

  it("accepts a comma as the decimal separator, ignores letters, and allows only one separator", () => {
    expect(sanitiseNumberText("81,4")).toBe("81.4");
    expect(sanitiseNumberText("8a1x")).toBe("81");
    expect(sanitiseNumberText("1.2.3")).toBe("1.23");
    expect(sanitiseNumberText("-5")).toBe("5");
  });

  it("parses what is complete and nothing else", () => {
    expect(parseNumberText("")).toBeNull();
    expect(parseNumberText(".")).toBeNull();
    expect(parseNumberText("81.")).toBe(81);
    expect(parseNumberText(".5")).toBe(0.5);
    expect(parseNumberText("0")).toBe(0);
  });
});

describe("the starter form", () => {
  it("is within the number of questions the builder itself recommends", async () => {
    const { DEFAULT_QUESTIONS, SUGGESTED_MAX_QUESTIONS } = await import("./defaults");
    expect(DEFAULT_QUESTIONS.length).toBeLessThanOrEqual(SUGGESTED_MAX_QUESTIONS);
    expect(SUGGESTED_MAX_QUESTIONS).toBeLessThan(10);
  });
  it("does not ask what the app already knows, and every question has a unique id", async () => {
    const { DEFAULT_QUESTIONS } = await import("./defaults");
    const ids = DEFAULT_QUESTIONS.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain("sessions");
    expect(ids).not.toContain("photo");
  });
});
