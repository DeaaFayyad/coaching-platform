import { notFound } from "next/navigation";
import { WorkoutLoggerLoader } from "@/components/client/workout-logger-loader";
import { RecordsView } from "@/components/training/records-view";
import { MonthCalendar } from "@/components/training/month-calendar";
import { SessionSummary } from "@/components/training/session-summary";
import { ReactionBar, SessionComments } from "@/components/training/session-feedback";
import type { ClientRequest } from "@/lib/requests/rules";
import type { SessionMediaView } from "@/lib/data/session-media";
import type { SessionDetail, LoggerData, LoggerExercise } from "@/lib/data/training";

const ex = (over: Partial<LoggerExercise> & Pick<LoggerExercise, "key" | "exerciseId" | "name">): LoggerExercise => ({
  equipment: "barbell", exerciseType: "weight_reps", muscleGroup: "chest", programExerciseId: null, targetSets: 3, targetReps: "8", targetLoadKg: null, targetRpe: null, restSeconds: 90, notes: "", supersetGroup: null, priorBests: {}, sessionNote: "", skipped: false, cues: "", videoUrl: null, last: null, ...over,
});

const DATA: LoggerData = {
  recentExerciseIds: [], favouriteExerciseIds: [], coachName: "Sam", startedAt: new Date(Date.now() - 23 * 60_000).toISOString(), description: "", completed: false, repeatOfTitle: null,
  sessionId: "00000000-0000-4000-8000-000000000001", title: "Upper body A", performedOn: "2026-11-03", notes: "",
  exercises: [
    ex({ key: "a", exerciseId: "e1", name: "Barbell Bench Press", targetReps: "6-8", targetLoadKg: 60, targetRpe: 8, notes: "Pause on the chest. Smooth up.", cues: "Shoulder blades back and down. Feet planted.", priorBests: { max_weight: 62.5, est_1rm: 76 }, restSeconds: 120, last: { performedOn: "2026-10-27", sets: [{ setNumber: 1, reps: 8, weightKg: 57.5, isWarmup: false }, { setNumber: 2, reps: 8, weightKg: 57.5, isWarmup: false }, { setNumber: 3, reps: 7, weightKg: 57.5, isWarmup: false }] } }),
    ex({ key: "b", exerciseId: "e2", name: "Dumbbell Row", muscleGroup: "back", equipment: "dumbbell", supersetGroup: "A", targetReps: "10", last: { performedOn: "2026-10-27", sets: [{ setNumber: 1, reps: 10, weightKg: 24, isWarmup: false }, { setNumber: 2, reps: 10, weightKg: 24, isWarmup: false }] } }),
    ex({ key: "c", exerciseId: "e3", name: "Push-Up", muscleGroup: "chest", equipment: "bodyweight", exerciseType: "bodyweight_reps", supersetGroup: "A", targetReps: "12" }),
    ex({ key: "d", exerciseId: "e4", name: "Plank", muscleGroup: "core", equipment: "bodyweight", exerciseType: "duration", targetSets: 2, targetReps: "0:45", last: { performedOn: "2026-10-27", sets: [{ setNumber: 1, reps: null, weightKg: null, isWarmup: false, durationSeconds: 50 }] } }),
  ],
  saved: [], catalog: [],
};

const REQUESTS: ClientRequest[] = [
  { id: "r-squat", type: "form_check_video", title: "Bench press form video", instructions: "Film one working set from the side, whole body in frame.", exerciseId: "e1", exerciseLabel: "Bench press", exampleUrl: null, dueKind: "no_rush", dueOn: null, reminderMode: "at_exercise", repeatUntilDone: true, repeatCap: 3, status: "open", redoReason: "" },
  { id: "r-warm", type: "warmup_breakdown", title: "Walk me through your warm-up", instructions: "Show me or write out what you do before your first working set.", exerciseId: null, exerciseLabel: "", exampleUrl: null, dueKind: "no_rush", dueOn: null, reminderMode: "any_workout", repeatUntilDone: false, repeatCap: 3, status: "open", redoReason: "" },
  { id: "r-pump", type: "photo", title: "Post-workout pump photo", instructions: "", exerciseId: null, exerciseLabel: "", exampleUrl: null, dueKind: "no_rush", dueOn: null, reminderMode: "end_of_workout", repeatUntilDone: false, repeatCap: 3, status: "open", redoReason: "" },
];

const MEDIA: SessionMediaView[] = [
  { id: "m1", kind: "photo", exerciseId: "e1", setNumber: 3, caption: "", durationSeconds: null, mime: "image/jpeg", createdAt: "2026-11-03T01:00:00Z", thumbUrl: null, url: null, comments: [{ id: "c1", authorRole: "coach", body: "Great bar path. Keep the elbows tucked a touch more.", createdAt: "2026-11-03T02:00:00Z", mine: false }] },
  { id: "m2", kind: "video", exerciseId: "e2", setNumber: null, caption: "", durationSeconds: 14, mime: "video/mp4", createdAt: "2026-11-03T01:05:00Z", thumbUrl: null, url: null, comments: [] },
];

const set = (id: string, n: number, over: Partial<SessionDetail["exercises"][number]["sets"][number]>) => ({ id, setNumber: n, reps: 8, weightKg: 60, rpe: null, isWarmup: false, setType: "normal" as const, durationSeconds: null, distanceM: null, ...over });
const DETAIL: SessionDetail = {
  session: { id: "s", client_id: "c", program_id: null, program_day_id: null, title: "Upper body A", performed_on: "2026-11-02", started_at: "2026-11-02T00:00:00Z", completed_at: "2026-11-02T00:52:00Z", notes: "Felt strong today. Left shoulder a bit tight early on.", created_at: "", updated_at: "", description: "Heavier bench top set, then back work.", repeat_of: null },
  exercises: [
    { exerciseId: "e1", name: "Barbell Bench Press", type: "weight_reps", muscleGroup: "chest", note: "Top set felt smooth.", skipped: false, sets: [set("1", 1, { weightKg: 40, reps: 10, isWarmup: true, setType: "warmup" }), set("2", 2, { weightKg: 60, reps: 8, rpe: 8 }), set("3", 3, { weightKg: 62.5, reps: 6 }), set("4", 4, { weightKg: 50, reps: 10, setType: "drop" })] },
    { exerciseId: "e3", name: "Push-Up", type: "bodyweight_reps", muscleGroup: "chest", note: "", skipped: false, sets: [set("5", 1, { weightKg: null, reps: 14 })] },
    { exerciseId: "e4", name: "Plank", type: "duration", muscleGroup: "core", note: "", skipped: false, sets: [set("6", 1, { weightKg: null, reps: null, durationSeconds: 52 })] },
    { exerciseId: "e5", name: "Cable Fly", type: "weight_reps", muscleGroup: "chest", note: "Skipped, short on time.", skipped: true, sets: [] },
  ],
  prs: [{ id: "pr1", exerciseId: "e1", name: "Barbell Bench Press", type: "max_weight", value: 62.5, previousValue: 60, isBaseline: false }],
  totals: { sets: 5, reps: 40, volumeKg: 1295, durationSeconds: 52, distanceM: 0 },
  elapsedSeconds: 3120,
  muscles: [{ group: "chest", sets: 4, volumeKg: 1295 }, { group: "core", sets: 1, volumeKg: 0 }],
};

/** The v3 workout screens with made-up data: the live logger, a finished workout, records and the calendar. */
export default async function WorkoutPreview({ searchParams }: { searchParams: Promise<{ view?: string; month?: string }> }) {
  if (process.env.NODE_ENV === "production" || process.env.ENABLE_DEV_PREVIEWS !== "1") notFound();
  const { view = "logger" } = await searchParams;
  return (
    <main className="mx-auto grid max-w-lg gap-4 px-4 py-6">
      <nav aria-label="Preview" className="flex flex-wrap gap-3 text-sm underline">
        {["logger", "summary", "records", "calendar"].map((v) => (
          <a key={v} href={`?view=${v}`}>
            {v}
          </a>
        ))}
      </nav>
      {view === "logger" ? <WorkoutLoggerLoader data={DATA} media={MEDIA} requests={REQUESTS} shownCounts={{}} timeZone="Australia/Sydney" readiness={null} /> : null}
      {view === "summary" ? (
        <SessionSummary
          detail={DETAIL}
          media={null}
          readiness="Sleep ok · Soreness fresh · Energy high"
          prReactions={(id) => <ReactionBar sessionId="s" recordId={id} initial={[{ reaction: "fire", recordId: id, mine: false }]} label="Reactions to this personal best" />}
          feedback={
            <div className="grid gap-4">
              <ReactionBar sessionId="s" initial={[{ reaction: "strong", recordId: null, mine: false }, { reaction: "clap", recordId: null, mine: true }]} label="Reactions to this workout" />
              <SessionComments sessionId="s" viewer="client" otherName="Sam" initial={[{ id: "c1", authorRole: "coach", body: "Lovely pace on the bench top set.", createdAt: "2026-11-02T03:00:00Z", recordId: null, mine: false }]} />
            </div>
          }
        />
      ) : null}
      {view === "records" ? (
        <RecordsView
          data={{
            sessions: 14,
            records: [
              { exerciseId: "e1", name: "Barbell Bench Press", type: "weight_reps", muscleGroup: "chest", sessions: 9, heaviest: { value: 62.5, reps: 6, on: "2026-11-02" }, best1rm: { value: 75.1, on: "2026-11-02" }, bestSetVolume: { value: 480, on: "2026-10-27", kg: 60, reps: 8 }, bestSessionVolume: { value: 1295, on: "2026-11-02" }, bestReps: null, leastAssist: null, longestSeconds: null, furthestMetres: null, byReps: [{ reps: 5, kg: 65, on: "2026-10-20" }, { reps: 6, kg: 62.5, on: "2026-11-02" }, { reps: 8, kg: 60, on: "2026-11-02" }, { reps: 10, kg: 50, on: "2026-10-06" }] },
              { exerciseId: "e4", name: "Plank", type: "duration", muscleGroup: "core", sessions: 5, heaviest: null, best1rm: null, bestSetVolume: null, bestSessionVolume: null, bestReps: null, leastAssist: null, longestSeconds: { value: 75, on: "2026-10-27" }, furthestMetres: null, byReps: [] },
              { exerciseId: "e6", name: "Pull-Up", type: "bodyweight_reps", muscleGroup: "back", sessions: 7, heaviest: null, best1rm: null, bestSetVolume: null, bestSessionVolume: null, bestReps: { value: 9, on: "2026-11-01" }, leastAssist: null, longestSeconds: null, furthestMetres: null, byReps: [] },
              { exerciseId: "e7", name: "Assisted Pull-Up", type: "assisted_bodyweight", muscleGroup: "back", sessions: 4, heaviest: null, best1rm: null, bestSetVolume: null, bestSessionVolume: null, bestReps: { value: 8, on: "2026-10-30" }, leastAssist: { value: 25, on: "2026-10-30", reps: 6 }, longestSeconds: null, furthestMetres: null, byReps: [] },
            ],
          }}
        />
      ) : null}
      {view === "calendar" ? (
        <MonthCalendar monthStart="2026-11-01" today="2026-11-03" basePath="/dev/workout" sessionHref={() => "/dev/workout?view=summary"} days={[{ date: "2026-11-02", sessions: [{ id: "a", title: "Upper body A", sets: 14 }] }, { date: "2026-11-01", sessions: [{ id: "b", title: "Run", sets: 1 }, { id: "c", title: "Stretch", sets: 3 }] }]} />
      ) : null}
    </main>
  );
}
