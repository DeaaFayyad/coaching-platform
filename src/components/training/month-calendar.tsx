import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { CalendarDay } from "@/lib/data/history";
import { formatDMY, WEEKDAY_NAMES, weekdayMon0, type YMD } from "@/lib/format/au";
import { monthCells, shiftMonth } from "@/lib/training/calendar";
import { cn } from "@/lib/utils";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * A month of finished workouts, Monday first. Each day with a workout is a link; the list under the grid says the same thing in
 * words, so the picture is never the only way to read it. `basePath` is where the previous and next month links go;
 * `sessionHref` is where a workout opens.
 */
export function MonthCalendar({ monthStart, today, days, basePath, sessionHref }: { monthStart: YMD; today: YMD; days: CalendarDay[]; basePath: string; sessionHref: (sessionId: string) => string }) {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const year = Number(monthStart.slice(0, 4));
  const month = Number(monthStart.slice(5, 7));
  const cells = monthCells(monthStart);
  const prev = shiftMonth(monthStart, -1).slice(0, 7);
  const next = shiftMonth(monthStart, 1).slice(0, 7);
  const total = days.reduce((n, d) => n + d.sessions.length, 0);

  return (
    <section aria-labelledby="cal-title" className="grid gap-3">
      <div className="flex items-center justify-between">
        <Link href={`${basePath}?month=${prev}`} aria-label="Previous month" className="flex size-11 items-center justify-center rounded-xl border outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <ChevronLeftIcon className="size-5" aria-hidden />
        </Link>
        <h2 id="cal-title" className="text-headline">
          {MONTHS[month - 1]} {year}
        </h2>
        <Link href={`${basePath}?month=${next}`} aria-label="Next month" className="flex size-11 items-center justify-center rounded-xl border outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <ChevronRightIcon className="size-5" aria-hidden />
        </Link>
      </div>
      <div aria-hidden className="grid grid-cols-7 gap-1 text-center text-micro text-muted-foreground">
        {WEEKDAY_NAMES.map((n) => (
          <span key={n}>{n.slice(0, 3)}</span>
        ))}
      </div>
      <ol className="grid grid-cols-7 gap-1">
        {cells.map((date, i) => {
          if (!date) return <li key={`blank-${i}`} aria-hidden />;
          const day = byDate.get(date);
          const num = Number(date.slice(8, 10));
          const words = day ? `${num}, ${WEEKDAY_NAMES[weekdayMon0(date)]} ${formatDMY(date)}: ${day.sessions.map((s) => s.title).join(", ")}` : "";
          const base = cn("flex aspect-square flex-col items-center justify-center rounded-xl text-body tabular-nums", date === today && "ring-2 ring-ring");
          // Days with no workout are just numbers: the list under the grid carries the information, so they are hidden from screen readers.
          return (
            <li key={date} aria-hidden={day ? undefined : true}>
              {day ? (
                <Link href={sessionHref(day.sessions[0].id)} aria-label={words} className={cn(base, "bg-primary text-primary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50")}>
                  {num}
                  {day.sessions.length > 1 ? <span aria-hidden className="mt-0.5 flex gap-0.5">{day.sessions.slice(0, 3).map((x) => <span key={x.id} className="size-1 rounded-full bg-current" />)}</span> : null}
                </Link>
              ) : (
                <span className={cn(base, "bg-muted/50 text-muted-foreground")}>{num}</span>
              )}
            </li>
          );
        })}
      </ol>
      <div>
        <h3 className="text-body font-semibold">
          {total === 0 ? "No workouts this month" : `${total} ${total === 1 ? "workout" : "workouts"} this month`}
        </h3>
        {total === 0 ? <p className="text-caption text-muted-foreground">Pick another month, or head to Train to start one.</p> : null}
        <ul className="mt-1 grid gap-1">
          {days.flatMap((d) =>
            d.sessions.map((s) => (
              <li key={s.id}>
                <Link href={sessionHref(s.id)} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border bg-card px-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  <span className="text-body">{s.title}</span>
                  <span className="text-caption tabular-nums text-muted-foreground">
                    {formatDMY(d.date)} · {s.sets} {s.sets === 1 ? "set" : "sets"}
                  </span>
                </Link>
              </li>
            )),
          )}
        </ul>
      </div>
    </section>
  );
}
