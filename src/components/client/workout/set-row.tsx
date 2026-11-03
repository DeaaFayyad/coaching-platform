"use client";

import { CheckIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { SetDraft, SetKind } from "@/lib/training/draft";
import { TYPE_SPECS, type ExerciseType } from "@/lib/training/exercise-types";
import { cn } from "@/lib/utils";

const KINDS: { kind: SetKind; mark: string; label: string; hint: string }[] = [
  { kind: "normal", mark: "", label: "Normal set", hint: "A working set" },
  { kind: "warmup", mark: "W", label: "Warm-up", hint: "Doesn't count towards records or volume" },
  { kind: "drop", mark: "D", label: "Drop set", hint: "Lighter weight straight after" },
  { kind: "failure", mark: "F", label: "To failure", hint: "Until you couldn't do another" },
];
const MARK_STYLE: Record<SetKind, string> = {
  normal: "text-muted-foreground",
  warmup: "bg-warning-soft text-warning-soft-foreground",
  drop: "bg-info-soft text-info-soft-foreground",
  failure: "bg-brand-soft text-brand-soft-foreground",
};

/** The column header for a set table: SET, PREVIOUS, the boxes this type shows, RPE, and the tick. */
export function SetTableHeader({ type, trackRpe }: { type: ExerciseType; trackRpe: boolean }) {
  const spec = TYPE_SPECS[type];
  const heading = (f: (typeof spec.fields)[number]) => (f === "weight" ? (spec.weightLabel ?? "kg") : f === "reps" ? "Reps" : f === "duration" ? "Time" : "km");
  return (
    <div aria-hidden className="grid items-center gap-1.5 px-0.5 text-micro font-medium uppercase text-muted-foreground" style={{ gridTemplateColumns: setColumns(type, trackRpe) }}>
      <span className="text-center">Set</span>
      <span>Previous</span>
      {spec.fields.map((f) => (
        <span key={f} className="text-center">
          {heading(f)}
        </span>
      ))}
      {trackRpe && spec.fields.includes("reps") ? <span className="text-center">RPE</span> : null}
      <span className="text-center">Done</span>
    </div>
  );
}

const setColumns = (type: ExerciseType, trackRpe: boolean) => {
  const spec = TYPE_SPECS[type];
  const boxes = spec.fields.map(() => "minmax(0,1fr)");
  if (trackRpe && spec.fields.includes("reps")) boxes.push("3rem");
  // Narrow on purpose: at 375px the number boxes still need room for "57.5" and the previous column for "57.5×8".
  return ["2.25rem", "minmax(0,1.1fr)", ...boxes, "2.75rem"].join(" ");
};

/**
 * One set: its number (tap it to say warm-up, drop or failure), what you did last time (tap to copy it in), the boxes for this
 * kind of exercise, and the tick that completes it. Every control is at least 44px, so it works one-handed mid-set.
 */
export function SetRow({
  index,
  set,
  type,
  previous,
  onUsePrevious,
  placeholderWeight,
  placeholderReps,
  placeholderDuration,
  placeholderDistance,
  trackRpe,
  exerciseName,
  onChange,
  onToggleDone,
}: {
  index: number;
  set: SetDraft;
  type: ExerciseType;
  /** Last time's set as a short phrase, or "–". */
  previous?: string;
  onUsePrevious?: () => void;
  placeholderWeight: string;
  placeholderReps: string;
  placeholderDuration: string;
  placeholderDistance: string;
  trackRpe: boolean;
  exerciseName: string;
  onChange: (patch: Partial<SetDraft>) => void;
  onToggleDone: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const cell = "h-12 px-1 text-center text-base tabular-nums";
  const spec = TYPE_SPECS[type];
  const label = `${exerciseName} set ${index + 1}`;
  const weightWords = spec.weightMeaning === "added" ? "added weight in kilograms" : spec.weightMeaning === "assistance" ? "assistance in kilograms" : "weight in kilograms";
  const kind = KINDS.find((k) => k.kind === set.setType) ?? KINDS[0];
  const canCopy = previous && previous !== "–" && onUsePrevious;
  return (
    <li className="grid items-center gap-1.5" style={{ gridTemplateColumns: setColumns(type, trackRpe) }}>
      <Popover open={menu} onOpenChange={setMenu}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={`Set ${index + 1} of ${exerciseName}, ${kind.label}. Change the kind of set`} className={cn("flex h-12 items-center justify-center rounded-lg text-body font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50", MARK_STYLE[set.setType])}>
            {kind.mark || index + 1}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-1">
          <ul aria-label="Kind of set" className="grid">
            {KINDS.map((k) => (
              <li key={k.kind}>
                <button
                  type="button"
                  aria-pressed={set.setType === k.kind}
                  onClick={() => {
                    onChange({ setType: k.kind });
                    setMenu(false);
                  }}
                  className={cn("flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50", set.setType === k.kind && "bg-muted")}
                >
                  <span className={cn("flex size-8 items-center justify-center rounded-md text-body font-semibold", MARK_STYLE[k.kind])}>{k.mark || index + 1}</span>
                  <span className="grid">
                    <span className="text-body font-medium">{k.label}</span>
                    <span className="text-caption text-muted-foreground">{k.hint}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>

      <button
        type="button"
        onClick={onUsePrevious}
        disabled={!canCopy}
        aria-label={canCopy ? `Last time: ${previous}. Tap to use it for set ${index + 1}` : `No previous set for set ${index + 1}`}
        className="h-12 truncate rounded-lg px-1 text-left text-caption text-muted-foreground outline-none enabled:hover:bg-muted enabled:hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {previous ?? "–"}
      </button>

      {spec.fields.map((field) => {
        if (field === "weight") return <Input key={field} value={set.weight} onChange={(e) => onChange({ weight: e.target.value })} inputMode="decimal" placeholder={placeholderWeight || spec.weightLabel || "kg"} aria-label={`${label} ${weightWords}`} className={cell} />;
        if (field === "reps") return <Input key={field} value={set.reps} onChange={(e) => onChange({ reps: e.target.value })} inputMode="numeric" placeholder={placeholderReps || "reps"} aria-label={`${label} reps`} className={cell} />;
        if (field === "duration") return <Input key={field} value={set.duration} onChange={(e) => onChange({ duration: e.target.value })} inputMode="numeric" placeholder={placeholderDuration || "m:ss"} aria-label={`${label} time, minutes and seconds`} className={cell} />;
        return <Input key={field} value={set.distance} onChange={(e) => onChange({ distance: e.target.value })} inputMode="decimal" placeholder={placeholderDistance || "km"} aria-label={`${label} distance in kilometres`} className={cell} />;
      })}
      {trackRpe && spec.fields.includes("reps") ? <Input value={set.rpe} onChange={(e) => onChange({ rpe: e.target.value })} inputMode="decimal" placeholder="RPE" aria-label={`${label} RPE`} className={cell} /> : null}

      <Button type="button" onClick={onToggleDone} variant={set.done ? "default" : "outline"} aria-pressed={set.done} aria-label={`${set.done ? "Undo" : "Complete"} set ${index + 1} of ${exerciseName}`} className={cn("h-12 w-11 p-0", set.done && "motion-safe:animate-tick")}>
        <CheckIcon className="size-6" aria-hidden />
      </Button>
    </li>
  );
}
