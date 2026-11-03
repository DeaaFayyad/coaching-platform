"use client";

import { useState } from "react";
import { ProgramCalendar } from "@/components/coach/program-calendar";
import { moveDay } from "@/lib/training/program-calendar";
import type { ProgramTree, TreeDay, TreeExercise } from "@/lib/training/tree";

const GROUP: Record<string, string> = { bench: "chest", ohp: "shoulders", row: "back", pulldown: "back", curl: "biceps", pushdown: "triceps", squat: "quads", rdl: "hamstrings", hipthrust: "glutes", calf: "calves", plank: "core" };
const ex = (id: string, sets: number): TreeExercise => ({ id: `${id}-${sets}-${Math.random().toString(36).slice(2, 6)}`, exercise_id: id, sets, reps: "8-10", target_load_kg: null, target_rpe: null, rest_seconds: 90, notes: "", superset_group: null });
const day = (id: string, name: string, ...e: TreeExercise[]): TreeDay => ({ id, name, notes: "", exercises: e });

const makeWeek = (i: number) => ({
  id: `w${i}`,
  name: i === 5 ? "Deload" : null,
  days: [
    day(`w${i}-a`, "Upper A", ex("bench", i === 5 ? 2 : 4), ex("row", i === 5 ? 2 : 4), ex("ohp", 3), ex("curl", 3), ex("pushdown", 3)),
    day(`w${i}-b`, "Lower A", ex("squat", i === 5 ? 2 : 5), ex("rdl", 4), ex("calf", 4), ex("plank", 3)),
    day(`w${i}-c`, "Upper B", ex("pulldown", 4), ex("bench", 3), ex("ohp", 3), ex("curl", 2)),
    day(`w${i}-d`, "Lower B", ex("hipthrust", 4), ex("squat", 3), ex("rdl", 3)),
  ],
});

const START: ProgramTree = { id: "p", name: "Upper / Lower", description: "", schedule_weekdays: [0, 1, 3, 4], weeks: Array.from({ length: 6 }, (_, i) => makeWeek(i)) };

export function Demo() {
  const [tree, setTree] = useState(START);
  const [opened, setOpened] = useState<string | null>(null);
  return (
    <div className="grid gap-3">
      <ProgramCalendar tree={tree} groupOf={(id) => GROUP[id]} onMove={(from, to) => setTree((t) => moveDay(t, from, to))} onOpenDay={(w, id) => setOpened(`Week ${w + 1}: ${id}`)} />
      {opened ? <p role="status" className="text-caption text-muted-foreground">Would open {opened} in the builder.</p> : null}
    </div>
  );
}
