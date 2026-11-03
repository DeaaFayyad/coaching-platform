import { describe, expect, it } from "vitest";
import { effectiveReminder, matchExercise, resolveDraft } from "./resolve";
import { createRequestsSchema, reviewSchema, requestEventSchema } from "@/lib/validation/requests";
import { answered, bring, cardsAt, checklistItems, completionRate, finishList, initialPromptState, later, silence, isQuietTime, maxPrompts, needsAnswer, promptsFor, timingLine, todayList, type ClientRequest } from "./rules";
import { BUILTIN_TEMPLATES, CANT_REASONS, CLIENT_STATUS, COACH_STATUS, REQUEST_TYPES, TYPE_SPECS, blankDraft, oneLine } from "./spec";
import { suggestRequests } from "./suggest";

const UUID = "00000000-0000-4000-8000-000000000001";
const req = (over: Partial<ClientRequest> = {}): ClientRequest => ({
  id: "r1", type: "form_check_video", title: "Squat form video", instructions: "", exerciseId: "squat", exerciseLabel: "Squat", exampleUrl: null,
  dueKind: "no_rush", dueOn: null, reminderMode: "at_exercise", repeatUntilDone: true, repeatCap: 3, status: "open", redoReason: "", ...over,
});
const ctx = (over: Partial<Parameters<typeof promptsFor>[1]> = {}) => ({ moment: "enter_exercise" as const, exerciseId: "squat", shown: {}, quiet: false, ...over });

describe("how often a request is brought up", () => {
  it("is once unless the coach chose 'repeat until done', and then never more than the cap", () => {
    expect(maxPrompts({ repeatUntilDone: false, repeatCap: 5 })).toBe(1);
    expect(maxPrompts({ repeatUntilDone: true, repeatCap: 3 })).toBe(3);
    expect(maxPrompts({ repeatUntilDone: true, repeatCap: 99 })).toBe(10);
    expect(maxPrompts({ repeatUntilDone: true, repeatCap: 0 })).toBe(1);
  });

  it("stops at the cap for this workout, request by request", () => {
    const r = req();
    expect(promptsFor([r], ctx({ shown: { r1: 2 } }))).toHaveLength(1);
    expect(promptsFor([r], ctx({ shown: { r1: 3 } }))).toHaveLength(0);
    expect(promptsFor([r, req({ id: "r2", exerciseId: "squat" })], ctx({ shown: { r1: 3 } })).map((x) => x.id)).toEqual(["r2"]);
    // A request that does not repeat is only brought up the once.
    expect(promptsFor([req({ repeatUntilDone: false })], ctx({ shown: { r1: 1 } }))).toHaveLength(0);
  });

  it("comes up on its own exercise: when it is opened, after a set, after the exercise, and not on others", () => {
    const r = req();
    for (const moment of ["enter_exercise", "after_set", "after_exercise"] as const) expect(promptsFor([r], ctx({ moment }))).toHaveLength(1);
    expect(promptsFor([r], ctx({ exerciseId: "bench" }))).toHaveLength(0);
    expect(promptsFor([r], ctx({ moment: "start", exerciseId: null }))).toHaveLength(0);
    expect(promptsFor([r], ctx({ moment: "finish", exerciseId: null }))).toHaveLength(0);
  });

  it("any-workout requests come up when the workout opens; end-of-workout ones on the finish sheet; Today and check-in ones never in a workout", () => {
    const any = req({ id: "a", reminderMode: "any_workout", exerciseId: null });
    const end = req({ id: "e", reminderMode: "end_of_workout", exerciseId: null });
    const today = req({ id: "t", reminderMode: "today_screen", exerciseId: null });
    const check = req({ id: "c", reminderMode: "next_check_in", exerciseId: null });
    const all = [any, end, today, check];
    expect(promptsFor(all, ctx({ moment: "start", exerciseId: null })).map((r) => r.id)).toEqual(["a"]);
    // On the finish sheet anything still waiting that belongs to the workout is offered once more.
    expect(promptsFor(all, ctx({ moment: "finish", exerciseId: null })).map((r) => r.id)).toEqual(["a", "e"]);
    expect(promptsFor(all, ctx({ moment: "after_set", exerciseId: "squat" }))).toHaveLength(0);
  });

  it("on the finish sheet, a request tied to a lift they did is offered again, and one tied to a lift they didn't is not", () => {
    const r = req({ repeatCap: 3 });
    expect(promptsFor([r], ctx({ moment: "finish", exerciseId: null, doneExerciseIds: ["squat"] }))).toHaveLength(1);
    expect(promptsFor([r], ctx({ moment: "finish", exerciseId: null, doneExerciseIds: ["bench"] }))).toHaveLength(0);
  });

  it("only brings up what is still waiting: an answered, reviewed or closed request is left alone, a redo is asked again", () => {
    for (const status of ["submitted", "reviewed", "closed"] as const) expect(promptsFor([req({ status })], ctx())).toHaveLength(0);
    expect(promptsFor([req({ status: "needs_redo" })], ctx())).toHaveLength(1);
    expect(needsAnswer({ status: "open" })).toBe(true);
    expect(needsAnswer({ status: "submitted" })).toBe(false);
  });

  it("in the client's quiet hours there are no re-prompts, only what they open or the finish list", () => {
    const r = req();
    expect(promptsFor([r], ctx({ quiet: true, moment: "after_set" }))).toHaveLength(0);
    expect(promptsFor([r], ctx({ quiet: true, moment: "after_exercise" }))).toHaveLength(0);
    expect(promptsFor([req({ reminderMode: "any_workout", exerciseId: null })], ctx({ quiet: true, moment: "start", exerciseId: null }))).toHaveLength(0);
    expect(promptsFor([r], ctx({ quiet: true, moment: "enter_exercise" }))).toHaveLength(1);
    expect(promptsFor([req({ reminderMode: "end_of_workout", exerciseId: null })], ctx({ quiet: true, moment: "finish", exerciseId: null }))).toHaveLength(1);
  });

  it("knows quiet hours across midnight", () => {
    expect([21, 23, 0, 3, 6].every((h) => isQuietTime(h))).toBe(true);
    expect([7, 12, 18, 20].some((h) => isQuietTime(h))).toBe(false);
    expect(isQuietTime(25)).toBe(isQuietTime(1));
  });

  it("builds the end-of-workout checklist and the finish list without ever blocking anything", () => {
    const end = req({ id: "e", reminderMode: "end_of_workout", exerciseId: null });
    const atSquat = req({ id: "s" });
    const done = req({ id: "d", reminderMode: "end_of_workout", status: "submitted" });
    expect(checklistItems([end, atSquat, done]).map((r) => r.id)).toEqual(["e"]);
    expect(finishList([end, atSquat, done], ["squat"]).map((r) => r.id)).toEqual(["e", "s"]);
    expect(finishList([end, atSquat, done], ["bench"]).map((r) => r.id)).toEqual(["e"]);
  });

  it("orders the Today list by date, newest-titled last, and keeps check-in-only requests out of it", () => {
    const a = req({ id: "a", title: "B title", dueKind: "by_date", dueOn: "2026-11-10", reminderMode: "today_screen" });
    const b = req({ id: "b", title: "A title", reminderMode: "today_screen" });
    const c = req({ id: "c", reminderMode: "next_check_in" });
    expect(todayList([b, c, a]).map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("words a client reads", () => {
  it("never says a client owes something, even when a date has passed", () => {
    const lines = [
      timingLine({ dueKind: "this_session", dueOn: null }, "2026-11-03"),
      timingLine({ dueKind: "by_date", dueOn: "2026-11-01" }, "2026-11-03"),
      timingLine({ dueKind: "by_date", dueOn: "2026-11-03" }, "2026-11-03"),
      timingLine({ dueKind: "by_date", dueOn: "2026-11-04" }, "2026-11-03"),
      timingLine({ dueKind: "by_date", dueOn: "2026-11-20" }, "2026-11-03"),
      ...Object.values(CLIENT_STATUS),
      ...CANT_REASONS.map((r) => r.label),
    ];
    for (const l of lines) expect(l, l).not.toMatch(/\b(overdue|late|missed|failed|behind|owe|due|forgot|didn'?t)\b/i);
    expect(timingLine({ dueKind: "no_rush", dueOn: null }, "2026-11-03")).toBe("");
    expect(timingLine({ dueKind: "by_date", dueOn: "2026-11-20" }, "2026-11-03")).toContain("20/11");
  });

  it("gives the coach clear names for the five statuses", () => {
    expect(Object.keys(COACH_STATUS)).toEqual(["open", "submitted", "reviewed", "needs_redo", "closed"]);
    expect(COACH_STATUS.needs_redo.label).toBe("Needs redo");
  });

  it("the reasons a client can give are a fixed list", () => {
    expect(CANT_REASONS.map((r) => r.key)).toEqual(["no_space", "no_camera_setup", "injured", "need_example", "other"]);
  });
});

describe("the completion rate", () => {
  it("counts answered over sent, and never counts a withdrawn, unanswered request against the client", () => {
    expect(completionRate([])).toEqual({ sent: 0, answered: 0, rate: null });
    expect(completionRate([{ status: "open", answered: false }, { status: "submitted", answered: true }, { status: "reviewed", answered: true }, { status: "needs_redo", answered: true }])).toEqual({ sent: 4, answered: 3, rate: 75 });
    expect(completionRate([{ status: "closed", answered: false }, { status: "closed", answered: true }, { status: "open", answered: false }])).toEqual({ sent: 2, answered: 1, rate: 50 });
  });
});

describe("suggestions for the coach", () => {
  const lifts = [{ id: "sq", name: "Barbell Back Squat" }, { id: "bp", name: "Barbell Bench Press" }, { id: "dl", name: "Deadlift" }];
  const facts = { weeksSinceJoined: 0, programLifts: lifts, painArea: null, decided: [], openRequests: [] };

  it("suggests a squat video and a warm-up in a new client's first week, as drafts only", () => {
    const s = suggestRequests(facts);
    expect(s.map((x) => x.key)).toEqual(["week1-sq", "week1-warmup"]);
    expect(s[0].draft).toMatchObject({ type: "form_check_video", exerciseId: "sq" });
    expect(s[0].reason).toMatch(/new this week/i);
  });

  it("suggests the lift involved when they mentioned pain, ahead of the first-week ones", () => {
    const s = suggestRequests({ ...facts, painArea: "knee" });
    expect(s[0].key).toBe("pain-sq");
    expect(s[0].reason.toLowerCase()).toContain("knee");
  });

  it("does not suggest anything for an established client with nothing going on", () => {
    expect(suggestRequests({ ...facts, weeksSinceJoined: 12 })).toEqual([]);
  });

  it("leaves out what the coach already dealt with or asked for, and offers at most three", () => {
    expect(suggestRequests({ ...facts, decided: ["week1-sq"] }).map((x) => x.key)).toEqual(["week1-warmup"]);
    expect(suggestRequests({ ...facts, openRequests: [{ type: "form_check_video", exerciseId: "sq" }, { type: "warmup_breakdown", exerciseId: null }] })).toEqual([]);
    expect(suggestRequests({ ...facts, painArea: "shoulder" }).length).toBeLessThanOrEqual(3);
  });

  it("works from facts alone: nothing about media, and every suggestion is a draft the coach must send", () => {
    for (const s of suggestRequests({ ...facts, painArea: "back" })) {
      expect(Object.keys(s)).toEqual(["key", "reason", "draft"]);
      expect(JSON.stringify(s)).not.toMatch(/storage_path|signed|\.mp4|\.jpg/);
    }
  });
});

describe("the request form's rules", () => {
  const base = { client_ids: [UUID], type: "form_check_video" as const, title: "Squat form", reminder_mode: "any_workout" as const };

  it("accepts a plain request and fills in gentle defaults", () => {
    const r = createRequestsSchema.parse(base);
    expect(r).toMatchObject({ due_kind: "no_rush", repeat_until_done: false, repeat_cap: 3, origin: "coach" });
  });

  it("needs a client, a title, a date for 'by a date', and an https example link", () => {
    expect(createRequestsSchema.safeParse({ ...base, client_ids: [] }).success).toBe(false);
    expect(createRequestsSchema.safeParse({ ...base, title: "  " }).success).toBe(false);
    expect(createRequestsSchema.safeParse({ ...base, due_kind: "by_date" }).success).toBe(false);
    expect(createRequestsSchema.safeParse({ ...base, due_kind: "by_date", due_on: "2026-11-20" }).success).toBe(true);
    expect(createRequestsSchema.safeParse({ ...base, example_url: "http://x.example/v" }).success).toBe(false);
    expect(createRequestsSchema.safeParse({ ...base, example_url: "https://youtu.be/abc" }).success).toBe(true);
  });

  it("'when they reach this exercise' is accepted without an exercise (it falls back instead of blocking), but a type with no exercise cannot carry one", () => {
    expect(createRequestsSchema.safeParse({ ...base, reminder_mode: "at_exercise" }).success).toBe(true);
    expect(createRequestsSchema.safeParse({ ...base, reminder_mode: "at_exercise", exercise_id: UUID }).success).toBe(true);
    expect(createRequestsSchema.safeParse({ ...base, type: "photo", reminder_mode: "today_screen", exercise_id: UUID }).success).toBe(false);
  });

  it("caps the reminders at 10 and the clients at 50", () => {
    expect(createRequestsSchema.safeParse({ ...base, repeat_cap: 11 }).success).toBe(false);
    expect(createRequestsSchema.safeParse({ ...base, client_ids: Array.from({ length: 51 }, () => UUID) }).success).toBe(false);
  });

  it("every ready-made template is a valid request", () => {
    for (const t of BUILTIN_TEMPLATES) {
      const d = t.draft;
      const ok = createRequestsSchema.safeParse({ client_ids: [UUID], type: d.type, title: d.title, instructions: d.instructions, exercise_label: d.exerciseLabel, reminder_mode: d.reminderMode === "at_exercise" ? "any_workout" : d.reminderMode, repeat_until_done: d.repeatUntilDone, repeat_cap: d.repeatCap, exercise_id: null });
      expect(ok.success, t.name).toBe(true);
    }
    expect(BUILTIN_TEMPLATES.map((t) => t.name)).toEqual(expect.arrayContaining(["Bench press form video", "Post-workout pump photo", "Warm-up routine breakdown", "Posing video"]));
  });

  it("every type has a spec, an answer way and a default reminder", () => {
    for (const t of REQUEST_TYPES) {
      expect(TYPE_SPECS[t].answers.length).toBeGreaterThan(0);
      expect(blankDraft(t).reminderMode).toBe(TYPE_SPECS[t].defaultReminder);
    }
  });

  it("a redo needs a reason, a looks-good does not, and a 'can't' reason is only for 'can't'", () => {
    expect(reviewSchema.safeParse({ submission_id: UUID, verdict: "redo", comment: "" }).success).toBe(false);
    expect(reviewSchema.safeParse({ submission_id: UUID, verdict: "redo", comment: "Film from the side" }).success).toBe(true);
    expect(reviewSchema.safeParse({ submission_id: UUID, verdict: "looks_good" }).success).toBe(true);
    expect(requestEventSchema.safeParse({ request_id: UUID, kind: "shown", reason: "no_space", surface: "today" }).success).toBe(false);
    expect(requestEventSchema.safeParse({ request_id: UUID, kind: "cant", reason: "no_space", surface: "today" }).success).toBe(true);
    expect(requestEventSchema.safeParse({ request_id: UUID, kind: "cant", reason: "because I said so", surface: "today" }).success).toBe(false);
  });

  it("shortens a list line without cutting a word", () => {
    expect(oneLine("short")).toBe("short");
    expect(oneLine("word ".repeat(40), 30).endsWith("…")).toBe(true);
    expect(oneLine("word ".repeat(40), 30).length).toBeLessThanOrEqual(31);
  });
});

describe("what is in front of the client during a workout", () => {
  const squat = req({ id: "sq", repeatCap: 3 });
  const pump = req({ id: "pump", reminderMode: "end_of_workout", exerciseId: null, repeatUntilDone: false });
  const base = { quiet: false, exerciseId: "squat" as string | null };

  it("shows a card when the exercise opens and does not count it again while it is still there", () => {
    const a = bring(initialPromptState(), [squat], { ...base, moment: "enter_exercise" });
    expect(a.newlyShown).toEqual(["sq"]);
    expect(cardsAt(a.state, [squat], "squat").map((r) => r.id)).toEqual(["sq"]);
    const b = bring(a.state, [squat], { ...base, moment: "after_set" });
    expect(b.newlyShown).toEqual([]);
    expect(b.state.shown.sq).toBe(1);
  });

  it("re-prompts after 'Later' (after a set, then after the exercise) and then stops at the cap of three", () => {
    let st = initialPromptState();
    const seen: number[] = [];
    for (const moment of ["enter_exercise", "after_set", "after_exercise", "after_set", "after_exercise"] as const) {
      const r = bring(st, [squat], { ...base, moment });
      st = r.state;
      seen.push(r.newlyShown.length);
      st = later(st, "sq");
    }
    expect(seen).toEqual([1, 1, 1, 0, 0]);
    expect(st.shown.sq).toBe(3);
  });

  it("'Not today' ends it for the rest of the workout, and an answer ends it too", () => {
    const first = bring(initialPromptState(), [squat], { ...base, moment: "enter_exercise" }).state;
    const quiet = silence(first, "sq");
    expect(cardsAt(quiet, [squat], "squat")).toEqual([]);
    expect(bring(quiet, [squat], { ...base, moment: "after_set" }).newlyShown).toEqual([]);
    const done = answered(first, "sq");
    expect(bring(done, [squat], { ...base, moment: "after_exercise" }).newlyShown).toEqual([]);
  });

  it("starts from what the server already counted, so a refresh cannot reset the cap", () => {
    const st = initialPromptState({ sq: 3 });
    expect(bring(st, [squat], { ...base, moment: "enter_exercise" }).newlyShown).toEqual([]);
  });

  it("lists what is still open on the finish sheet once, however many times the sheet is opened", () => {
    const a = bring(initialPromptState(), [pump, squat], { moment: "finish", exerciseId: null, quiet: false, doneExerciseIds: ["squat"] });
    expect(a.newlyShown.sort()).toEqual(["pump", "sq"]);
    const again = bring(a.state, [pump, squat], { moment: "finish", exerciseId: null, quiet: false, doneExerciseIds: ["squat"] });
    expect(again.newlyShown).toEqual([]);
    expect(again.state.shown).toEqual(a.state.shown);
    expect(cardsAt(again.state, [pump, squat], "finish")).toHaveLength(2);
  });

  it("never blocks anything: with every card silenced the lists are simply empty", () => {
    let st = initialPromptState();
    st = silence(silence(st, "sq"), "pump");
    expect(bring(st, [pump, squat], { moment: "finish", exerciseId: null, quiet: false, doneExerciseIds: ["squat"] }).newlyShown).toEqual([]);
  });
});

describe("linking a typed exercise to the library", () => {
  const lib = [
    { id: "bench", name: "Barbell Bench Press", muscle_group: "chest", equipment: "barbell", source: "builtin" },
    { id: "bench-pl", name: "Bench Press - Powerlifting", muscle_group: "chest", equipment: "barbell", source: "free-exercise-db" },
    { id: "squat", name: "Barbell Back Squat", muscle_group: "quads", equipment: "barbell", source: "builtin" },
    { id: "dead", name: "Conventional Deadlift", muscle_group: "back", equipment: "barbell", source: "builtin" },
    { id: "old", name: "Retired Press", muscle_group: "chest", equipment: "barbell", archived: true },
  ];

  it("finds the right lift for what a coach types", () => {
    expect(matchExercise("Bench press", lib)?.id).toBe("bench");
    expect(matchExercise("squat", lib)?.id).toBe("squat");
    expect(matchExercise("deadlift", lib)?.id).toBe("dead");
    expect(matchExercise("Barbell Back Squat", lib)?.id).toBe("squat");
  });

  it("does not guess: nothing, too short, or not in the library", () => {
    for (const t of ["", "  ", "be", "posing", "zzzzzz", "Retired Press"]) expect(matchExercise(t, lib), t).toBeNull();
  });

  it("reminder falls back to 'during any workout' when there is no exercise, and is left alone otherwise", () => {
    expect(effectiveReminder("at_exercise", null)).toBe("any_workout");
    expect(effectiveReminder("at_exercise", undefined)).toBe("any_workout");
    expect(effectiveReminder("at_exercise", "bench")).toBe("at_exercise");
    expect(effectiveReminder("end_of_workout", null)).toBe("end_of_workout");
  });

  it("a built-in template is linked to its library exercise and sends as it is", () => {
    for (const t of BUILTIN_TEMPLATES.filter((x) => x.libraryName)) {
      const r = resolveDraft(t.draft, lib, t.libraryName);
      expect(r.matched, t.name).not.toBeNull();
      expect(r.draft.exerciseId).toBe(r.matched?.id);
      expect(r.draft.exerciseLabel).toBe("");
      expect(r.draft.reminderMode).toBe("at_exercise");
    }
    expect(BUILTIN_TEMPLATES.find((t) => t.id === "builtin-bench")?.libraryName).toBe("Barbell Bench Press");
  });

  it("typed text with no match keeps the words and uses 'during any workout' instead of blocking", () => {
    const r = resolveDraft({ ...blankDraft("form_check_video"), exerciseLabel: "Zottman curl", reminderMode: "at_exercise" }, lib);
    expect(r.matched).toBeNull();
    expect(r.draft).toMatchObject({ exerciseId: null, exerciseLabel: "Zottman curl", reminderMode: "any_workout" });
  });

  it("a request type with no exercise never carries one", () => {
    const r = resolveDraft({ ...blankDraft("posing_video"), exerciseLabel: "Bench press" }, lib);
    expect(r.draft).toMatchObject({ exerciseId: null, exerciseLabel: "" });
  });
});
