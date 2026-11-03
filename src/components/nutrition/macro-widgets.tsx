import { cn } from "@/lib/utils";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });

/**
 * Calorie ring: eaten against the target. Pure SVG, no chart library. Going past the target is information, never an
 * error: the ring keeps its colour and the centre says "above target" (D-144).
 */
export function CalorieRing({ eaten, target, size = 148 }: { eaten: number; target: number | null; size?: number }) {
  const stroke = 12;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ratio = target && target > 0 ? Math.min(eaten / target, 1) : 0;
  const left = target === null ? null : Math.round(target - eaten);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={target === null ? `${nf.format(eaten)} calories eaten` : `${nf.format(eaten)} of ${nf.format(target)} calories eaten`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-muted" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - ratio)}
          className={cn("transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none", "text-primary")}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-2xl font-semibold tabular-nums">{left === null ? nf.format(eaten) : nf.format(Math.abs(left))}</span>
        <span className="text-xs text-muted-foreground">{left === null ? "kcal eaten" : left >= 0 ? "kcal left" : "kcal above target"}</span>
      </div>
    </div>
  );
}

/**
 * One macro as a labelled progress bar: "Protein 92 / 180 g". `minimum` is for protein and fibre, where the target is a floor
 * and more is simply more. Neither kind is ever drawn as an error when it goes past the target.
 */
export function MacroBar({ label, eaten, target, unit = "g", minimum = false }: { label: string; eaten: number; target: number | null; unit?: string; minimum?: boolean }) {
  const pct = target && target > 0 ? Math.min((eaten / target) * 100, 100) : 0;
  const past = target !== null && eaten > target ? Math.round(eaten - target) : 0;
  return (
    <div className="grid gap-1">
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {nf.format(eaten)}
          {target !== null ? ` / ${nf.format(target)}` : ""} {unit}
          {past > 0 ? <span className="sr-only">{minimum ? " target met" : ` ${nf.format(past)} ${unit} above target`}</span> : null}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={target ?? undefined} aria-valuenow={Math.round(eaten)}>
        <div className={cn("h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none", "bg-primary")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Where the calories came from: a stacked bar with a legend (4/4/9 kcal per gram). */
export function MacroSplitBar({ split }: { split: { proteinPct: number; carbsPct: number; fatPct: number } | null }) {
  if (!split) return <p className="text-sm text-muted-foreground">No data yet.</p>;
  const parts = [
    { label: "Protein", pct: split.proteinPct, className: "bg-primary" },
    { label: "Carbs", pct: split.carbsPct, className: "bg-primary/55" },
    { label: "Fat", pct: split.fatPct, className: "bg-primary/25" },
  ];
  return (
    <div className="grid gap-2">
      <div className="flex h-4 overflow-hidden rounded-full bg-muted" role="img" aria-label={`Calories from protein ${split.proteinPct}%, carbs ${split.carbsPct}%, fat ${split.fatPct}%`}>
        {parts.map((p) => (
          <div key={p.label} className={p.className} style={{ width: `${p.pct}%` }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span className={cn("size-3 rounded-sm", p.className)} aria-hidden /> {p.label} <span className="tabular-nums text-muted-foreground">{p.pct}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
