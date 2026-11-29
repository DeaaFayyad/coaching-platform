"use client";

import { plural } from "@/lib/format/plural";
import { ArrowLeftIcon, ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon, GripVerticalIcon, MoreHorizontalIcon } from "lucide-react";
import { useState } from "react";
import { SegmentedControl } from "@/components/ds/segmented-control";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { HEAT_GROUPS, WEEKDAY_SHORT, dayStats, heatLevel, muscleCoverage, visibleWeeks, weekLayout, type DayRef } from "@/lib/training/program-calendar";
import type { ProgramTree, TreeDay } from "@/lib/training/tree";
import { cn } from "@/lib/utils";

const pretty = (v: string) => v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

const HEAT_STYLE = ["bg-muted/50 text-muted-foreground", "bg-brand-soft text-brand-soft-foreground", "bg-primary/35 text-foreground", "bg-primary/60 text-neutral-950 dark:bg-primary/80 dark:text-white", "bg-primary text-primary-foreground"] as const;

type Size = "1" | "2" | "4";

/**
 * The program as a calendar: one, two or four weeks at a time, each day a card on its weekday, with the sets each muscle group gets in
 * the week underneath. Drag a day to another place (or use its Move menu: every move works from the keyboard too). A week whose days
 * don't match the ticked training weekdays is shown as a flexible list, not tied to weekdays.
 */
export function ProgramCalendar({
  tree,
  groupOf,
  onMove,
  onOpenDay,
  currentWeek,
  statusOf,
  initialSize = "2",
}: {
  tree: ProgramTree;
  groupOf: (exerciseId: string) => string | undefined;
  onMove: (from: DayRef, to: { week: number; index: number }) => void;
  onOpenDay: (weekIndex: number, dayId: string) => void;
  /** The week the client is in now (shown first and marked), when the calendar is a client's. */
  currentWeek?: number;
  /** A small badge for a day, such as "Done" (only a client's program has these). */
  statusOf?: (weekIndex: number, dayId: string) => { label: string; done: boolean } | null;
  initialSize?: Size;
}) {
  const [size, setSize] = useState<Size>(initialSize);
  const [start, setStart] = useState(currentWeek ?? 0);
  const [dragging, setDragging] = useState<DayRef | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const shown = visibleWeeks(tree.weeks.length, start, Number(size));
  const first = shown[0] ?? 0;
  const last = shown[shown.length - 1] ?? 0;

  const drop = (week: number, index: number) => {
    if (dragging) onMove(dragging, { week, index });
    setDragging(null);
    setOver(null);
  };

  return (
    <section aria-label="Training calendar" className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl<Size> label="Weeks shown" size="sm" value={size} onChange={setSize} options={[{ value: "1", label: "1 week" }, { value: "2", label: "2 weeks" }, { value: "4", label: "4 weeks" }]} />
        <div className="flex items-center gap-1">
          <Button type="button" variant="outline" size="icon" aria-label="Earlier weeks" disabled={first === 0} onClick={() => setStart(Math.max(0, first - Number(size)))}>
            <ChevronLeftIcon aria-hidden />
          </Button>
          <span className="min-w-24 text-center text-sm tabular-nums text-muted-foreground" role="status">
            {shown.length === 0 ? "No weeks" : first === last ? `Week ${first + 1}` : `Weeks ${first + 1} to ${last + 1}`} of {tree.weeks.length}
          </span>
          <Button type="button" variant="outline" size="icon" aria-label="Later weeks" disabled={last >= tree.weeks.length - 1} onClick={() => setStart(first + Number(size))}>
            <ChevronRightIcon aria-hidden />
          </Button>
        </div>
        <p className="text-caption text-muted-foreground">Drag a day to move it, or use its Move menu.</p>
      </div>

      {shown.map((wi) => {
        const week = tree.weeks[wi];
        const layout = weekLayout(week, tree.schedule_weekdays);
        const coverage = muscleCoverage(week, groupOf);
        const totalSets = Object.values(coverage).reduce((a, b) => a + b, 0);
        const title = week.name || `Week ${wi + 1}`;
        const cells: { key: string; weekday: number | null; day: TreeDay | null; index: number }[] = layout.scheduled
          ? layout.slots.map((d, weekday) => ({ key: `${wi}-${weekday}`, weekday, day: d, index: d ? week.days.indexOf(d) : -1 }))
          : week.days.map((d, i) => ({ key: `${wi}-${d.id}`, weekday: null, day: d, index: i }));
        return (
          <article key={week.id} aria-labelledby={`cal-week-${wi}`} className="@container grid gap-3 rounded-2xl bg-card p-3 ring-1 ring-foreground/10 sm:p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 id={`cal-week-${wi}`} className="text-headline">
                {title}
                {currentWeek === wi ? <span className="ml-2 align-middle text-caption font-normal text-primary">This week</span> : null}
              </h3>
              <p className="text-caption text-muted-foreground">
                {week.days.length} {week.days.length === 1 ? "day" : "days"} · {plural(totalSets, "set")}{layout.scheduled ? "" : week.days.length > 0 ? " · any order" : ""}
              </p>
            </div>

            {week.days.length === 0 ? (
              <div
                onDragOver={(e) => dragging && e.preventDefault()}
                onDrop={() => drop(wi, 0)}
                className={cn("rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground", over === `${wi}-empty` && "border-primary bg-brand-soft")}
                onDragEnter={() => dragging && setOver(`${wi}-empty`)}
              >
                A rest week. Drag a day here to give it training.
              </div>
            ) : (
              <>
                {layout.scheduled ? (
                  <div aria-hidden className="hidden grid-cols-7 gap-2 text-center text-micro font-medium uppercase text-muted-foreground @3xl:grid">
                    {WEEKDAY_SHORT.map((d) => (
                      <span key={d}>{d}</span>
                    ))}
                  </div>
                ) : null}
                <ol className={cn("grid gap-2", layout.scheduled ? "grid-cols-2 @xl:grid-cols-4 @3xl:grid-cols-7" : "grid-cols-2 @xl:grid-cols-4")}>
                  {cells.map((c) => {
                    const target = c.day ? c.index : null;
                    return (
                      <li
                        key={c.key}
                        className={cn("min-w-0", layout.scheduled && !c.day && "hidden @3xl:block")}
                        onDragOver={(e) => target !== null && dragging && e.preventDefault()}
                        onDragEnter={() => target !== null && dragging && setOver(c.key)}
                        onDragLeave={() => over === c.key && setOver(null)}
                        onDrop={(e) => {
                          if (target === null) return;
                          e.preventDefault();
                          drop(wi, target);
                        }}
                      >
                        {c.day ? (
                          <DayCard
                            day={c.day}
                            weekday={c.weekday}
                            stats={dayStats(c.day, groupOf)}
                            isOver={over === c.key}
                            isDragging={dragging?.week === wi && dragging.day === c.index}
                            canEarlier={c.index > 0}
                            canLater={c.index < week.days.length - 1}
                            canPrevWeek={wi > 0}
                            canNextWeek={wi < tree.weeks.length - 1}
                            status={statusOf?.(wi, c.day.id) ?? null}
                            onOpen={() => onOpenDay(wi, c.day!.id)}
                            onDragStart={() => setDragging({ week: wi, day: c.index })}
                            onDragEnd={() => {
                              setDragging(null);
                              setOver(null);
                            }}
                            onEarlier={() => onMove({ week: wi, day: c.index }, { week: wi, index: c.index - 1 })}
                            onLater={() => onMove({ week: wi, day: c.index }, { week: wi, index: c.index + 1 })}
                            onPrevWeek={() => onMove({ week: wi, day: c.index }, { week: wi - 1, index: tree.weeks[wi - 1].days.length })}
                            onNextWeek={() => onMove({ week: wi, day: c.index }, { week: wi + 1, index: 0 })}
                          />
                        ) : (
                          <div aria-hidden className="h-full min-h-20 rounded-xl border border-dashed border-border/60" />
                        )}
                      </li>
                    );
                  })}
                  {dragging && !layout.scheduled ? (
                    <li onDragOver={(e) => e.preventDefault()} onDrop={() => drop(wi, week.days.length)} className="grid min-h-20 place-items-center rounded-xl border border-dashed text-caption text-muted-foreground">
                      Drop here for the end of this week
                    </li>
                  ) : null}
                </ol>
              </>
            )}

            <div className="grid gap-1.5">
              <p className="text-caption font-medium text-muted-foreground">Sets per muscle group this week</p>
              {/* As many tiles across as fit with their whole name: never cut short. */}
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-1.5">
                {HEAT_GROUPS.map((g) => (
                  <li key={g} title={`${pretty(g)}: ${plural(coverage[g], "set")}`} className={cn("grid min-h-12 content-center rounded-lg px-1 py-1 text-center", HEAT_STYLE[heatLevel(coverage[g])])}>
                    <span className="text-micro leading-tight break-words">{pretty(g)}</span>
                    <span className="text-body font-semibold tabular-nums">
                      {coverage[g]}
                      <span className="sr-only"> sets</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </article>
        );
      })}
      <p className="text-caption text-muted-foreground">Darker means more sets. It shows where the work goes, nothing more: how much is right depends on the person.</p>
    </section>
  );
}

function DayCard({
  day,
  weekday,
  stats,
  isOver,
  isDragging,
  canEarlier,
  canLater,
  canPrevWeek,
  canNextWeek,
  status,
  onOpen,
  onDragStart,
  onDragEnd,
  onEarlier,
  onLater,
  onPrevWeek,
  onNextWeek,
}: {
  day: TreeDay;
  weekday: number | null;
  stats: ReturnType<typeof dayStats>;
  isOver: boolean;
  isDragging: boolean;
  canEarlier: boolean;
  canLater: boolean;
  canPrevWeek: boolean;
  canNextWeek: boolean;
  status: { label: string; done: boolean } | null;
  onOpen: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onEarlier: () => void;
  onLater: () => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
}) {
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", day.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={cn("grid h-full min-h-20 min-w-0 cursor-grab grid-cols-1 content-start gap-1 overflow-hidden rounded-xl border bg-background p-2 active:cursor-grabbing", isOver && "border-primary bg-brand-soft", isDragging && "opacity-50")}
    >
      <div className="flex items-start gap-1">
        <GripVerticalIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 rounded text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <span className="block truncate text-body font-medium">{day.name}</span>
          <span className="sr-only">{weekday !== null ? `, ${WEEKDAY_SHORT[weekday]}` : ""}. Open this day to edit it.</span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${day.name}`}>
              <MoreHorizontalIcon aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={!canEarlier} onSelect={onEarlier}>
              <ArrowLeftIcon aria-hidden /> Earlier in this week
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!canLater} onSelect={onLater}>
              <ArrowRightIcon aria-hidden /> Later in this week
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!canPrevWeek} onSelect={onPrevWeek}>
              <ChevronLeftIcon aria-hidden /> To the previous week
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!canNextWeek} onSelect={onNextWeek}>
              <ChevronRightIcon aria-hidden /> To the next week
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <p className="text-caption tabular-nums text-muted-foreground">
        {weekday !== null ? `${WEEKDAY_SHORT[weekday]} · ` : ""}
        {stats.exercises} {stats.exercises === 1 ? "exercise" : "exercises"} · {plural(stats.sets, "set")}
      </p>
      {stats.groups.length > 0 ? <p title={stats.groups.map(pretty).join(", ")} className="line-clamp-2 text-micro text-muted-foreground">{stats.groups.map(pretty).join(", ")}</p> : null}
      {status ? <p className={cn("text-micro font-medium", status.done ? "text-primary" : "text-muted-foreground")}>{status.label}</p> : null}
    </div>
  );
}
