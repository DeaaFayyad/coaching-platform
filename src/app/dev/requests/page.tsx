import { notFound } from "next/navigation";
import { RequestsCard } from "@/components/client/requests/requests-card";
import { RequestRows } from "@/components/coach/requests/request-rows";
import { ReviewLine, SubmissionBody } from "@/components/coach/requests/submission-view";
import { Demo, ProgressionDemo, WorkoutDemo } from "./demo";
import type { CoachRequestItem, SubmissionView } from "@/lib/data/requests";
import type { ClientRequest } from "@/lib/requests/rules";

const base = { exampleUrl: null, dueOn: null, repeatUntilDone: true, repeatCap: 3, redoReason: "", exerciseLabel: "" } as const;
const REQUESTS: ClientRequest[] = [
  { ...base, id: "a", type: "form_check_video", title: "Squat form video", instructions: "Film one working set from the side, whole body in frame. 20 to 30 seconds is plenty.", exerciseId: "sq", exerciseLabel: "Squat", dueKind: "by_date", dueOn: "2026-11-04", reminderMode: "at_exercise", status: "open" },
  { ...base, id: "b", type: "weigh_in", title: "Weekly weigh-in", instructions: "First thing in the morning if you can.", exerciseId: null, dueKind: "no_rush", reminderMode: "today_screen", status: "open" },
  { ...base, id: "c", type: "warmup_breakdown", title: "Walk me through your warm-up", instructions: "Show me, or write it out.", exerciseId: null, dueKind: "this_session", reminderMode: "any_workout", status: "needs_redo", redoReason: "Could you film it from further back so I can see your feet?" },
];

const COACH_ROWS: CoachRequestItem[] = [
  { id: "1", clientId: "c1", clientName: "Mia Chen", type: "form_check_video", title: "Squat form video", status: "submitted", createdAt: "2026-10-30T00:00:00Z", updatedAt: "2026-11-02T00:00:00Z", dueKind: "no_rush", dueOn: null, exerciseLabel: "Squat", submittedAt: "2026-11-02T01:00:00Z", cantCount: 0, lastReason: null },
  { id: "2", clientId: "c2", clientName: "Olivia Park", type: "weigh_in", title: "Weekly weigh-in", status: "open", createdAt: "2026-10-28T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z", dueKind: "by_date", dueOn: "2026-11-06", exerciseLabel: "", submittedAt: null, cantCount: 1, lastReason: "no_space" },
  { id: "3", clientId: "c1", clientName: "Mia Chen", type: "photo", title: "Post-workout pump photo", status: "reviewed", createdAt: "2026-10-20T00:00:00Z", updatedAt: "2026-10-22T00:00:00Z", dueKind: "no_rush", dueOn: null, exerciseLabel: "", submittedAt: "2026-10-21T00:00:00Z", cantCount: 0, lastReason: null },
];

const VIDEO: SubmissionView = { id: "v1", kind: "video", body: "", value: null, unit: null, durationSeconds: 24, createdAt: "2026-11-02T01:00:00Z", status: "uploaded", verdict: null, reviewComment: "", reviewedAt: null, thumbUrl: null, url: "about:blank", notes: [{ id: "n1", at: 4.5, body: "Hips rise first here. Try driving the chest up." }, { id: "n2", at: 12, body: "Lovely depth on this rep." }] };

const SUBS: SubmissionView[] = [
  { id: "s1", kind: "text", body: "5 minutes on the bike, then bar-only squats and some hip circles.", value: null, unit: null, durationSeconds: null, createdAt: "2026-11-02T01:00:00Z", status: "uploaded", verdict: "redo", reviewComment: "Thanks! Could you film it from further back so I can see your feet?", reviewedAt: "2026-11-02T03:00:00Z", thumbUrl: null, url: null, notes: [] },
  { id: "s2", kind: "number", body: "", value: 81.4, unit: "kg", durationSeconds: null, createdAt: "2026-11-02T01:00:00Z", status: "uploaded", verdict: "looks_good", reviewComment: "", reviewedAt: "2026-11-02T03:00:00Z", thumbUrl: null, url: null, notes: [] },
];

/** The Coach Requests screens with made-up data and no database: the form, the lists, an answer and its review, the client's cards. */
export default async function RequestsPreview({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if (process.env.NODE_ENV === "production" || process.env.ENABLE_DEV_PREVIEWS !== "1") notFound();
  const { view = "coach" } = await searchParams;
  return (
    <main className="mx-auto grid max-w-lg gap-6 px-4 py-6">
      <nav aria-label="Preview" className="flex flex-wrap gap-3 text-sm underline">
        {["coach", "form", "client", "workout"].map((v) => (
          <a key={v} href={`?view=${v}`}>
            {v}
          </a>
        ))}
      </nav>
      {view === "coach" ? (
        <>
          <h1 className="text-title">Requests</h1>
          <RequestRows items={COACH_ROWS} />
          <ProgressionDemo />
          <section aria-label="A video with notes" className="grid gap-3 rounded-2xl border bg-card p-4">
            <SubmissionBody s={VIDEO} timeZone="Australia/Sydney" canAnnotate />
          </section>
          <section aria-labelledby="ans" className="grid gap-3 rounded-2xl border bg-card p-4">
            <h2 id="ans" className="text-headline">
              Their answers
            </h2>
            {SUBS.map((s) => (
              <div key={s.id} className="grid gap-3">
                <SubmissionBody s={s} timeZone="Australia/Sydney" />
                <ReviewLine s={s} who="Your review" />
              </div>
            ))}
          </section>
        </>
      ) : null}
      {view === "form" ? <Demo /> : null}
      {view === "client" ? <RequestsCard requests={REQUESTS} today="2026-11-03" coachName="Sam Rivera" /> : null}
      {view === "workout" ? <WorkoutDemo requests={REQUESTS} /> : null}
    </main>
  );
}
