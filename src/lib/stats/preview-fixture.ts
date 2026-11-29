import type { HubData } from "@/lib/data/hub";
import { addDays } from "@/lib/format/au";
import { movingAverage, weightTrend } from "@/lib/progress/moving-average";
import { assembleHub, type HubRaw } from "./assemble";
import { mergePrMilestones } from "./merge-prs";

/**
 * Made-up clients for looking at the hub without a database (the /dev/hub page, which is off unless ENABLE_DEV_PREVIEWS=1,
 * and never exists in production). The same stories the tests use: steady, plateau, comeback, brand new, gone quiet.
 */
export type Story = "steady" | "plateau" | "comeback" | "new" | "quiet";
export const STORIES: Story[] = ["steady", "plateau", "comeback", "new", "quiet"];

const TODAY = "2026-11-04";
const sessionsFor = (from: string, perWeek: number[], kg = 3000) => perWeek.flatMap((n, w) => [0, 1, 3, 4].slice(0, n).map((d) => ({ date: addDays(from, w * 7 + d), kg, sets: 18 })));

export function previewHub(story: Story, viewer: "client" | "coach"): HubData {
  const start = story === "new" ? addDays(TODAY, -2) : story === "quiet" ? "2026-06-01" : "2026-08-03";
  const names = new Map([["sq", "Back Squat"], ["bp", "Bench Press"], ["rdl", "Romanian Deadlift"]]);
  const perWeek = story === "steady" ? [...Array(13).fill(4), 2] : story === "plateau" ? [...Array(13).fill(3), 2] : story === "comeback" ? [4, 4, 4, 4, 4, 0, 0, 0, 0, 0, 0, 0, 0, 1] : story === "quiet" ? [4, 4, 4, 4, 4, 4, 4, 4, ...Array(14).fill(0)] : [1];
  const sessions = story === "new" ? [{ date: addDays(TODAY, -1), kg: 1800, sets: 12 }] : sessionsFor(start, perWeek);
  const lift = (id: string, base: number, step: number) => sessions.filter((_, i) => i % 2 === 0).map((s, i) => ({ exercise_id: id, date: s.date, e1rm: Math.round((base + (story === "plateau" ? 0 : i * step)) * 10) / 10, top: Math.round(base * 0.85) }));
  const lifts = story === "new" ? [] : [...lift("sq", 50, 1.4), ...lift("bp", 40, 0.8), ...lift("rdl", 60, 1.1)];
  const weights = story === "new" ? [] : Array.from({ length: 80 }, (_, i) => ({ date: addDays(TODAY, i - 79), weightKg: Math.round((80 - (story === "plateau" ? 0 : i * 0.04) + Math.sin(i) * 0.4) * 10) / 10 }));

  const raw: HubRaw = {
    today: TODAY,
    startDate: start,
    program: { plannedPerWeek: story === "plateau" ? 3 : 4, startDate: start },
    training: { sessions, lifts },
    exerciseNames: names,
    records: story === "steady" ? [{ exerciseId: "sq", type: "max_weight", value: 72.5, achievedOn: "2026-11-02", isBaseline: false }, { exerciseId: "sq", type: "est_1rm", value: 84, achievedOn: "2026-11-02", isBaseline: false }, { exerciseId: "bp", type: "max_weight", value: 50, achievedOn: "2026-10-12", isBaseline: false }] : [],
    weights,
    bodySeries: story === "new" ? [] : [{ date: addDays(start, 2), value: 92 }, { date: addDays(TODAY, -3), value: 88.5 }],
    photos: [],
    checkInDates: story === "new" ? [] : Array.from({ length: 10 }, (_, i) => addDays(start, 7 * (i + 1))),
    firstMealOn: addDays(start, 1),
    foodWeeks: [{ weekStart: "2026-09-28", daysLogged: 5, adherencePct: 82 }, { weekStart: "2026-10-05", daysLogged: 6, adherencePct: 86 }, { weekStart: "2026-10-12", daysLogged: 4, adherencePct: 78 }, { weekStart: "2026-10-19", daysLogged: 7, adherencePct: 91 }, { weekStart: "2026-10-26", daysLogged: 6, adherencePct: 88 }, { weekStart: "2026-11-02", daysLogged: 3, adherencePct: 85 }],
    bestHabit: { name: "Daily steps", daysMet: 5 },
    existingMilestoneKeys: new Set(),
    headline: ["strength", "consistency", "body"],
    range: "since_start",
  };
  const c = assembleHub(raw);
  const series = movingAverage(weights);
  return {
    ...c,
    viewer,
    clientId: "00000000-0000-4000-8000-000000000001",
    firstName: "Mia",
    coachName: "Jordan Hayes",
    startDate: start,
    today: TODAY,
    prefs: { mainGoal: "Squat my bodyweight and feel strong", headline: ["strength", "consistency", "body"], chosenBy: "client", isSet: story !== "new" },
    range: "since_start",
    customFrom: null,
    photoPair: null,
    progress: { rows: [], series, trend: weightTrend(weights), summaries: [], photos: [] },
    note: story === "new" ? null : { body: "That squat last week was the best I've seen from you. Keep going.", createdAt: "2026-11-01T02:00:00Z" },
    unseen: mergePrMilestones(c.fresh.filter((m) => m.achievedOn >= addDays(TODAY, -14)).slice(0, 2).map((m) => ({ id: null, key: m.key, title: m.title, detail: m.detail, achievedOn: m.achievedOn }))),
    habits: [],
    recaps: story === "steady" ? [{ id: "00000000-0000-4000-8000-0000000000aa", dayNumber: 30 }, { id: "00000000-0000-4000-8000-0000000000ab", dayNumber: 60 }] : [],
  };
}
