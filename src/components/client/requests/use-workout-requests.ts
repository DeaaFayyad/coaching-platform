"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { recordRequestEvent } from "@/lib/actions/requests";
import { answered as markAnsweredState, bring, cardsAt, initialPromptState, later as laterState, silence as silenceState, type ClientRequest, type Moment, type PromptState, needsAnswer, isQuietTime, localHour } from "@/lib/requests/rules";
import { useRequestUploads } from "./use-request-uploads";

// Wall-clock reads live at module scope so components stay pure and the clock is only read from handlers.
const isQuietNow = (timeZone: string) => isQuietTime(localHour(new Date(), timeZone));

/**
 * What the coach has asked for, brought up during one workout. The rules are in `lib/requests/rules.ts` (a reminder is shown at most
 * the request's cap per workout, never in quiet hours except what the client opens themselves, and nothing ever blocks finishing);
 * this holds the state, notes each reminder shown (a count, no words), and owns the answer sheet and the upload queue.
 */
export function useWorkoutRequests({ requests, shownInitial, sessionId, timeZone, firstExerciseId }: { requests: ClientRequest[]; shownInitial: Record<string, number>; sessionId: string; timeZone: string; firstExerciseId: string | null }) {
  const waiting = useMemo(() => requests.filter(needsAnswer), [requests]);
  const initial = useMemo(() => {
    const start = bring(initialPromptState(shownInitial), waiting, { moment: "start", exerciseId: null, quiet: isQuietNow(timeZone) });
    const first = firstExerciseId ? bring(start.state, waiting, { moment: "enter_exercise", exerciseId: firstExerciseId, quiet: isQuietNow(timeZone) }) : start;
    return { state: first.state, shown: [...start.newlyShown, ...first.newlyShown] };
    // Worked out once, when the workout screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [state, setState] = useState<PromptState>(initial.state);
  const latest = useRef(state);
  const [answering, setAnswering] = useState<ClientRequest | null>(null);

  const note = useCallback((id: string, kind: "shown" | "later" | "passed", surface: "exercise" | "workout" | "finish") => void recordRequestEvent({ request_id: id, session_id: sessionId, kind, surface }), [sessionId]);

  useEffect(() => {
    for (const id of initial.shown) note(id, "shown", "workout");
  }, [initial, note]);

  const commit = useCallback((next: PromptState) => {
    latest.current = next;
    setState(next);
  }, []);

  const bringAt = useCallback(
    (moment: Moment, exerciseId: string | null, doneExerciseIds?: string[]) => {
      const r = bring(latest.current, waiting, { moment, exerciseId, quiet: isQuietNow(timeZone), doneExerciseIds });
      if (r.newlyShown.length === 0) return;
      commit(r.state);
      for (const id of r.newlyShown) note(id, "shown", moment === "finish" ? "finish" : exerciseId ? "exercise" : "workout");
    },
    [waiting, timeZone, commit, note],
  );

  const markAnswered = useCallback((id: string) => commit(markAnsweredState(latest.current, id)), [commit]);
  const uploads = useRequestUploads(markAnswered);

  return {
    waiting,
    state,
    uploads,
    answering,
    answer: setAnswering,
    bringAt,
    cardsAt: (key: string) => cardsAt(state, waiting, key),
    markAnswered,
    later: (id: string) => {
      commit(laterState(latest.current, id));
      note(id, "later", "workout");
    },
    silence: (id: string) => {
      commit(silenceState(latest.current, id));
      note(id, "passed", "workout");
    },
    /** End-of-workout requests for the tick-off list at the bottom: waiting ones, and ones sent during this workout. */
    endItems: requests.filter((r) => r.reminderMode === "end_of_workout" && (needsAnswer(r) || state.answered.includes(r.id))),
    isAnswered: (id: string) => state.answered.includes(id),
  };
}

export type WorkoutRequests = ReturnType<typeof useWorkoutRequests>;
