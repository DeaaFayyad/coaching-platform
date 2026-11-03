"use client";

import { FinishRequests, RequestChecklist, RequestPromptCard } from "@/components/client/requests/prompt-card";
import { ProgressionPanel } from "@/components/coach/progression-panel";
import { RequestForm, type RequestFormData } from "@/components/coach/requests/request-sheet";
import type { ClientRequest } from "@/lib/requests/rules";

const DATA: RequestFormData = {
  exercises: [
    { id: "sq", name: "Barbell Back Squat", muscle_group: "quads", equipment: "barbell", exercise_type: "weight_reps", aliases: [], source: "builtin", owner_coach_id: null },
    { id: "bp", name: "Barbell Bench Press", muscle_group: "chest", equipment: "barbell", exercise_type: "weight_reps", aliases: [], source: "builtin", owner_coach_id: null },
  ],
  recentIds: [],
  favouriteIds: [],
  templates: [{ id: "t1", name: "Knee check", type: "form_check_video", title: "Squat from the side", instructions: "", exerciseLabel: "Squat", exampleUrl: null, dueKind: "no_rush", reminderMode: "any_workout", repeatUntilDone: false, repeatCap: 3 }],
  clients: [
    { id: "c1", name: "Mia Chen" },
    { id: "c2", name: "Olivia Park" },
    { id: "c3", name: "Noah Smith" },
  ],
};

export function Demo() {
  return (
    <section className="grid gap-3 rounded-3xl border bg-popover p-5">
      <h1 className="text-title">Ask for something</h1>
      <RequestForm data={DATA} sessionId={null} onDone={() => {}} />
    </section>
  );
}

const noop = () => {};

/** The in-workout pieces: the card on a lift, the tick-off list at the bottom, and what the finish sheet offers. */
export function WorkoutDemo({ requests }: { requests: ClientRequest[] }) {
  return (
    <div className="grid gap-4">
      <RequestPromptCard request={requests[0]} coachName="Sam Rivera" lead="Sam asked for this lift" onNow={noop} onLater={noop} onNotToday={noop} />
      <RequestChecklist items={[{ ...requests[1], id: "y", reminderMode: "end_of_workout", title: "Post-workout pump photo", type: "photo" }, { ...requests[1], id: "z", reminderMode: "end_of_workout", title: "Posing video", type: "posing_video" }]} isAnswered={(id) => id === "z"} coachName="Sam Rivera" onNow={noop} />
      <section className="rounded-3xl border bg-popover p-4">
        <FinishRequests items={requests.slice(0, 2)} coachName="Sam Rivera" onNow={noop} onLater={noop} />
      </section>
    </div>
  );
}

/** "Ready for a little more?" on a client's Training tab. */
export function ProgressionDemo() {
  return (
    <ProgressionPanel
      clientId="c1"
      firstName="Mia"
      suggestions={[
        { key: "bench:62.5", exerciseId: "bench", name: "Barbell Bench Press", fromKg: 60, toKg: 62.5, reason: "Reached 10 reps on all 3 sets at 60 kg in each of their last two sessions." },
        { key: "row:34", exerciseId: "row", name: "Dumbbell Row", fromKg: 32, toKg: 34, reason: "Reached 12 reps on all 3 sets at 32 kg in each of their last two sessions." },
      ]}
    />
  );
}
