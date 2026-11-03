"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { ProgramCalendar } from "@/components/coach/program-calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { saveProgram } from "@/lib/actions/programs";
import { moveDay } from "@/lib/training/program-calendar";
import type { ProgramTree } from "@/lib/training/tree";
import { programTreeSchema } from "@/lib/validation/training";

const STATUS: Record<string, { label: string; done: boolean }> = {
  done: { label: "Done", done: true },
  in_progress: { label: "In progress", done: false },
  missed: { label: "Missed", done: false },
  due_today: { label: "Today", done: false },
};

/**
 * A client's program as a calendar on the coach's client page: one, two or four weeks, drag a day to move it, and the sets each muscle
 * group gets underneath. A move or a quick edit is saved straight away (the same save as the program editor, so the client's workouts
 * and history stay attached); if it can't be saved the calendar goes back to what it was.
 */
export function ClientTrainingCalendar({
  programId,
  initial,
  exerciseInfo,
  currentWeek,
  dayStates,
}: {
  programId: string;
  initial: ProgramTree;
  exerciseInfo: Record<string, { name: string; muscleGroup: string | null }>;
  currentWeek: number | undefined;
  /** This week's days and how each one is going, by program-day id. */
  dayStates: Record<string, string>;
}) {
  const router = useRouter();
  const [tree, setTree] = useState(initial);
  const [saving, startSaving] = useTransition();
  const [editing, setEditing] = useState<{ week: number; dayId: string } | null>(null);

  const persist = (next: ProgramTree, previous: ProgramTree, done: string) => {
    const parsed = programTreeSchema.safeParse(next);
    if (!parsed.success) {
      toast.error("That change isn't valid, so it wasn't saved.");
      setTree(previous);
      return;
    }
    setTree(next);
    startSaving(async () => {
      const result = await saveProgram(parsed.data);
      if (result.ok) {
        toast.success(done);
        router.refresh();
      } else {
        setTree(previous);
        toast.error(result.message);
      }
    });
  };

  const groupOf = useMemo(() => (id: string) => exerciseInfo[id]?.muscleGroup ?? undefined, [exerciseInfo]);
  const day = editing ? tree.weeks[editing.week]?.days.find((d) => d.id === editing.dayId) : undefined;

  return (
    <div className="grid gap-3" aria-busy={saving}>
      <ProgramCalendar
        tree={tree}
        groupOf={groupOf}
        currentWeek={currentWeek}
        initialSize="2"
        statusOf={(w, dayId) => (w === currentWeek ? (STATUS[dayStates[dayId]] ?? null) : null)}
        onMove={(from, to) => persist(moveDay(tree, from, to), tree, "Moved")}
        onOpenDay={(week, dayId) => setEditing({ week, dayId })}
      />
      {saving ? (
        <p role="status" className="text-caption text-muted-foreground">
          Saving…
        </p>
      ) : null}

      <Sheet open={!!day} onOpenChange={(o) => !o && setEditing(null)}>
        <SheetContent className="gap-0 overflow-y-auto">
          {day && editing ? (
            <QuickEdit
              key={day.id}
              programId={programId}
              weekLabel={tree.weeks[editing.week].name || `Week ${editing.week + 1}`}
              day={day}
              names={exerciseInfo}
              saving={saving}
              onSave={(edited) => {
                const next = structuredClone(tree);
                const target = next.weeks[editing.week].days.find((d) => d.id === day.id);
                if (target) Object.assign(target, edited);
                persist(next, tree, "Saved");
                setEditing(null);
              }}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function QuickEdit({
  programId,
  weekLabel,
  day,
  names,
  saving,
  onSave,
}: {
  programId: string;
  weekLabel: string;
  day: ProgramTree["weeks"][number]["days"][number];
  names: Record<string, { name: string }>;
  saving: boolean;
  onSave: (d: { name: string; exercises: typeof day.exercises }) => void;
}) {
  const [name, setName] = useState(day.name);
  const [rows, setRows] = useState(day.exercises);
  const set = (i: number, patch: Partial<(typeof rows)[number]>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <>
      <SheetHeader>
        <SheetTitle>Quick edit</SheetTitle>
        <SheetDescription>{weekLabel}. Sets and reps only; to add or swap an exercise use the full editor.</SheetDescription>
      </SheetHeader>
      <div className="grid gap-4 px-4 pb-4">
        <div className="grid gap-1.5">
          <Label htmlFor="qe-name">Day name</Label>
          <Input id="qe-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </div>
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">No exercises on this day yet.</p> : null}
        <ul className="grid gap-3">
          {rows.map((r, i) => (
            <li key={r.id} className="grid gap-1.5 rounded-xl border p-3">
              <p className="text-sm font-medium">{names[r.exercise_id]?.name ?? "Exercise"}</p>
              <div className="grid grid-cols-3 gap-2">
                <div className="grid gap-1">
                  <Label htmlFor={`qe-sets-${r.id}`} className="text-xs">
                    Sets
                  </Label>
                  <Input id={`qe-sets-${r.id}`} inputMode="numeric" value={String(r.sets)} onChange={(e) => set(i, { sets: Math.max(1, Math.min(20, Number(e.target.value.replace(/\D/g, "")) || 1)) })} />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor={`qe-reps-${r.id}`} className="text-xs">
                    Reps
                  </Label>
                  <Input id={`qe-reps-${r.id}`} value={r.reps} maxLength={20} onChange={(e) => set(i, { reps: e.target.value })} />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor={`qe-load-${r.id}`} className="text-xs">
                    Load (kg)
                  </Label>
                  <Input id={`qe-load-${r.id}`} inputMode="decimal" value={r.target_load_kg ?? ""} onChange={(e) => set(i, { target_load_kg: e.target.value === "" ? null : Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <SheetFooter>
        <Button type="button" disabled={saving || name.trim() === ""} onClick={() => onSave({ name: name.trim(), exercises: rows })}>
          Save
        </Button>
        <Button asChild variant="outline">
          <Link href={`/coach/programs/${programId}`}>Open the full editor</Link>
        </Button>
      </SheetFooter>
    </>
  );
}
