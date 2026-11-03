import { plural } from "@/lib/format/plural";
import { HeartHandshakeIcon, RefreshCwIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HubData } from "@/lib/data/hub";
import { formatDMY } from "@/lib/format/au";
import type { WeekResult } from "@/lib/stats/consistency";
import { cn } from "@/lib/utils";

const STATE_WORDS: Record<WeekResult["state"], string> = {
  hit: "a good week",
  repaired: "made up the next week",
  forgiven: "a flex week",
  short: "a lighter week",
  rest: "nothing planned",
  current_hit: "a good week so far",
  current: "this week so far",
};

/** One ring per week: how much of the plan was done. Always the same colour; the words say what it was. */
function Ring({ w }: { w: WeekResult }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  const frac = w.planned > 0 ? Math.min(1, w.done / w.planned) : 0;
  const label = `Week of ${formatDMY(w.weekStart)}: ${w.done} of ${plural(w.planned, "session")}, ${STATE_WORDS[w.state]}`;
  return (
    <li className="flex flex-col items-center gap-1" aria-label={label}>
      <svg viewBox="0 0 40 40" className="size-10" aria-hidden>
        <circle cx="20" cy="20" r={r} fill="none" stroke="var(--muted)" strokeWidth="5" />
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={w.state === "forgiven" ? `${c * frac * 0.5} ${c}` : `${c * frac} ${c}`}
          transform="rotate(-90 20 20)"
          opacity={w.state === "rest" ? 0.3 : 1}
        />
        <text x="20" y="24" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--foreground)">
          {w.planned > 0 ? w.done : "–"}
        </text>
      </svg>
      <span aria-hidden className="text-[10px] leading-none text-muted-foreground">
        {w.weekStart.slice(8, 10)}/{w.weekStart.slice(5, 7)}
      </span>
    </li>
  );
}

export function ConsistencySection({ d }: { d: HubData }) {
  const weeks = d.weeks.slice(-8);
  const total = d.heat.flat().reduce((n, c) => n + c.count, 0);
  const s = d.streak;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Consistency</CardTitle>
        <CardDescription>
          {d.thisWeek.planned > 0 ? `This week: ${d.thisWeek.done} of ${d.thisWeek.planned} planned sessions` : "Weeks count when you hit about three quarters of your plan"}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        {s.weeks > 0 ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-2xl font-semibold tabular-nums">{s.weeks}</span>
            <span className="text-sm">good {s.weeks === 1 ? "week" : "weeks"} in a row</span>
            {s.best > s.weeks ? <span className="text-xs text-muted-foreground">your best so far: {s.best}</span> : null}
          </p>
        ) : d.counters.totalSessions > 0 ? (
          <p className="text-sm text-muted-foreground">A new run starts with your next good week. Everything you&apos;ve done so far still counts.</p>
        ) : null}

        {d.thisWeek.planned > 0 ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <RefreshCwIcon className="size-4" aria-hidden />
            {s.flexAvailable ? "You have a flex week in hand: one lighter week in any four doesn't affect your run." : "You've used your flex week; it comes back after four weeks."}
          </p>
        ) : null}

        {weeks.length > 0 ? (
          <ol className="flex items-end justify-between gap-1" aria-label="Your last eight weeks">
            {weeks.map((w) => <Ring key={w.weekStart} w={w} />)}
          </ol>
        ) : null}

        <div className="grid gap-1.5">
          <div role="img" aria-label={`${plural(total, "session")} in the last 12 weeks`} className="grid gap-1 sm:max-w-md" style={{ gridTemplateColumns: `repeat(${d.heat.length}, minmax(0, 1fr))` }}>
            {d.heat.map((col, i) => (
              <div key={i} className="grid gap-1">
                {col.map((cell) => (
                  <span
                    key={cell.date}
                    title={`${formatDMY(cell.date)}: ${cell.count} ${cell.count === 1 ? "session" : "sessions"}`}
                    className={cn("flex aspect-square items-center justify-center rounded-[4px] text-[10px] font-semibold", cell.future ? "bg-transparent" : cell.level === 0 ? "bg-muted" : cell.level === 1 ? "bg-primary/50 text-primary-foreground" : "bg-primary text-primary-foreground")}
                  >
                    {cell.count >= 2 ? cell.count : ""}
                  </span>
                ))}
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Each square is a day (Monday at the top), the last 12 weeks. {total} {total === 1 ? "session" : "sessions"} in all.</p>
        </div>

        <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-3 text-sm sm:grid-cols-4" aria-label="Totals that only go up">
          <Total label="Workouts" value={d.counters.totalSessions} />
          <Total label="Total lifted" value={d.counters.totalKgLifted} unit="kg" />
          <Total label="Check-ins" value={d.counters.totalCheckIns} />
          <Total label={`Weeks with ${d.coachName.split(/\s+/)[0]}`} value={d.counters.weeksWithCoach} />
        </dl>
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <HeartHandshakeIcon className="size-4" aria-hidden /> These totals only ever go up.
        </p>
      </CardContent>
    </Card>
  );
}

function Total({ label, value, unit }: { label: string; value: number; unit?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">
        {new Intl.NumberFormat("en-AU").format(value)}
        {unit ? <span className="ml-1 text-xs font-normal text-muted-foreground">{unit}</span> : null}
      </dd>
    </div>
  );
}
