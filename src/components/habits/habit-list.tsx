"use client";

import { CheckIcon, DropletIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { logHabit } from "@/lib/actions/habits";
import type { HabitView } from "@/lib/data/habits";
import { habitInputLabel } from "@/lib/habits/labels";
import { formatWeekdayDM, WEEKDAY_NAMES, weekdayMon0 } from "@/lib/format/au";
import { cn } from "@/lib/utils";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });

/** The last seven days, oldest to newest: a tick when the habit was met, a ring when something was logged, with the weekday under each. */
export function WeekStrip({ grid, name }: { grid: HabitView["grid"]; name: string }) {
  return (
    <ol className="flex gap-2" aria-label={`${name}: last 7 days`}>
      {grid.map((g) => {
        const state = g.met ? "done" : g.value !== null ? "logged, target not reached" : "no entry";
        return (
          <li key={g.date} className="flex flex-col items-center gap-0.5" aria-label={`${formatWeekdayDM(g.date, true)}: ${state}`} title={`${formatWeekdayDM(g.date)}: ${state}`}>
            <span aria-hidden className={cn("flex size-4 items-center justify-center rounded-full border", g.met ? "border-primary bg-primary text-primary-foreground" : g.value !== null ? "border-primary/60 bg-primary/15" : "border-muted-foreground/40")}>
              {g.met ? <CheckIcon className="size-3" /> : null}
            </span>
            <span aria-hidden className="text-[10px] leading-none text-muted-foreground">
              {WEEKDAY_NAMES[weekdayMon0(g.date)][0]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * How the week is going, in positive terms. There is no "streak" to lose and nothing here changes after a quiet day. A week
 * with nothing in it is not shown to the client as "0 of 7": it is a fresh start. The coach still sees the plain count.
 */
function Consistency({ habit, forCoach }: { habit: HabitView; forCoach: boolean }) {
  if (habit.daysMet === 0 && !forCoach) return <span className="text-sm text-muted-foreground">A fresh start, any day</span>;
  return (
    <span className="text-sm">
      <span className="font-medium">{habit.daysMet} of 7 days</span>
      <span className="text-muted-foreground"> this week</span>
      {habit.weeks >= 2 ? <span className="ml-1.5 text-xs text-muted-foreground">· {habit.weeks} good weeks in a row</span> : null}
    </span>
  );
}

function HabitControl({ habit, date }: { habit: HabitView; date: string }) {
  const router = useRouter();
  const [text, setText] = useState(habit.today === null ? "" : String(habit.today));
  const [pending, startTransition] = useTransition();

  const save = (value: number) =>
    startTransition(async () => {
      const res = await callAction(logHabit({ habit_id: habit.id, date, value }));
      if (res) router.refresh();
    });

  if (habit.kind === "custom_check") {
    const done = (habit.today ?? 0) >= 1;
    return (
      <Button type="button" variant={done ? "default" : "outline"} className="h-12 min-w-28" aria-pressed={done} disabled={pending} onClick={() => save(done ? 0 : 1)}>
        <CheckIcon aria-hidden /> {done ? "Done" : "Mark done"}
      </Button>
    );
  }

  const value = Number(text.replace(",", "."));
  const valid = text.trim() !== "" && Number.isFinite(value) && value >= 0;
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save(value);
      }}
    >
      <label className="sr-only" htmlFor={`habit-${habit.id}`}>
        {habitInputLabel(habit)}
      </label>
      <Input id={`habit-${habit.id}`} value={text} onChange={(e) => setText(e.target.value)} inputMode="decimal" placeholder={habit.target ? String(habit.target) : "0"} className="h-12 w-28 text-center text-base" />
      <Button type="submit" className="h-12" disabled={!valid || pending}>
        Save
      </Button>
    </form>
  );
}

/** Today's habits with streaks and a 7-day strip. Pass `readOnly` for the coach's view. */
export function HabitList({ habits, date, readOnly = false }: { habits: HabitView[]; date: string; readOnly?: boolean }) {
  const visible = habits.filter((h) => h.active || h.builtIn);
  if (visible.length === 0) return <p className="text-sm text-muted-foreground">No habits set up yet.</p>;
  return (
    <ul className="grid gap-3">
      {visible.map((h) => {
        const met = h.target !== null ? (h.today ?? 0) >= h.target : (h.today ?? 0) > 0;
        return (
          <li key={h.id} className="grid gap-3 rounded-xl border p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-medium">
                  {h.builtIn ? <DropletIcon className="size-4 text-primary" aria-hidden /> : null}
                  {h.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {h.target !== null ? `Target ${nf.format(h.target)} ${h.unit ?? ""}` : "Daily"} · today {h.today === null ? "not logged" : `${nf.format(h.today)} ${h.unit ?? ""}`}
                  {met && h.kind !== "custom_check" ? " · target reached" : ""}
                </p>
              </div>
              <Consistency habit={h} forCoach={readOnly} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <WeekStrip grid={h.grid} name={h.name} />
              {readOnly ? null : h.builtIn ? (
                <Link href="/client/food" className="text-sm font-medium underline-offset-4 hover:underline">
                  Log water
                </Link>
              ) : (
                <HabitControl habit={h} date={date} />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
