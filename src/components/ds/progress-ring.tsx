import { cn } from "@/lib/utils";

type Tone = "primary" | "success" | "muted";
const TONES: Record<Tone, string> = { primary: "text-primary", success: "text-success", muted: "text-muted-foreground" };

/**
 * A ring that fills as `value` approaches `max` (it stops at full: going past a target is never drawn as an error). The middle
 * is yours: a number and a caption. Pure SVG, so it renders on the server and costs nothing to ship.
 */
export function ProgressRing({
  value,
  max,
  size = 120,
  stroke = 10,
  tone = "primary",
  label,
  children,
  className,
}: {
  value: number;
  max: number | null;
  size?: number;
  stroke?: number;
  tone?: Tone;
  /** What a screen reader hears. */
  label: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ratio = max && max > 0 ? Math.max(0, Math.min(value / max, 1)) : 0;
  return (
    <div className={cn("relative shrink-0", className)} style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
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
          className={cn("transition-[stroke-dashoffset] duration-500 ease-out-soft motion-reduce:transition-none", TONES[tone])}
        />
      </svg>
      {children ? <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div> : null}
    </div>
  );
}
