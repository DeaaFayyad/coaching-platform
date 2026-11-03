import { cn } from "@/lib/utils";

/**
 * Small, calm line illustrations for empty states. Drawn with the theme's own colours (so they follow dark and light and the
 * coach's brand) and hidden from screen readers: the words next to them say everything.
 */
export type IllustrationName = "workout" | "chart" | "inbox" | "calendar" | "food" | "photo" | "people" | "search";

const FRAME = "text-muted-foreground/60";
const ACCENT = "text-primary";
const SOFT = "text-brand-soft";

function Svg({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <svg aria-hidden viewBox="0 0 120 96" width="120" height="96" fill="none" strokeLinecap="round" strokeLinejoin="round" className={cn("h-24 w-30", className)}>
      {children}
    </svg>
  );
}

const ART: Record<IllustrationName, React.ReactNode> = {
  workout: (
    <>
      <ellipse cx="60" cy="82" rx="38" ry="5" className={cn("fill-current", SOFT)} />
      <rect x="12" y="38" width="9" height="24" rx="3" stroke="currentColor" strokeWidth="2.5" className={FRAME} />
      <rect x="22" y="31" width="9" height="38" rx="3" stroke="currentColor" strokeWidth="2.5" className={ACCENT} />
      <path d="M31 50h58" stroke="currentColor" strokeWidth="3" className={FRAME} />
      <rect x="89" y="31" width="9" height="38" rx="3" stroke="currentColor" strokeWidth="2.5" className={ACCENT} />
      <rect x="99" y="38" width="9" height="24" rx="3" stroke="currentColor" strokeWidth="2.5" className={FRAME} />
    </>
  ),
  chart: (
    <>
      <ellipse cx="60" cy="84" rx="42" ry="5" className={cn("fill-current", SOFT)} />
      <path d="M18 18v60h86" stroke="currentColor" strokeWidth="2.5" className={FRAME} />
      <path d="M28 62l20-16 16 10 24-30 12 8" stroke="currentColor" strokeWidth="3" className={ACCENT} />
      <circle cx="100" cy="34" r="4" className={cn("fill-current", ACCENT)} />
    </>
  ),
  inbox: (
    <>
      <ellipse cx="60" cy="84" rx="40" ry="5" className={cn("fill-current", SOFT)} />
      <path d="M22 52l12-26h52l12 26v24a4 4 0 0 1-4 4H26a4 4 0 0 1-4-4V52z" stroke="currentColor" strokeWidth="2.5" className={FRAME} />
      <path d="M22 52h28l4 8h12l4-8h28" stroke="currentColor" strokeWidth="2.5" className={ACCENT} />
    </>
  ),
  calendar: (
    <>
      <ellipse cx="60" cy="84" rx="40" ry="5" className={cn("fill-current", SOFT)} />
      <rect x="22" y="22" width="76" height="58" rx="8" stroke="currentColor" strokeWidth="2.5" className={FRAME} />
      <path d="M22 40h76M42 16v12M78 16v12" stroke="currentColor" strokeWidth="2.5" className={FRAME} />
      <path d="M44 58l8 8 16-16" stroke="currentColor" strokeWidth="3" className={ACCENT} />
    </>
  ),
  food: (
    <>
      <ellipse cx="60" cy="84" rx="40" ry="5" className={cn("fill-current", SOFT)} />
      <path d="M24 50h72a36 28 0 0 1-72 0z" stroke="currentColor" strokeWidth="2.5" className={FRAME} />
      <path d="M44 42c0-8 8-8 8-16M60 42c0-8 8-8 8-16M76 42c0-8 8-8 8-16" stroke="currentColor" strokeWidth="2.5" className={ACCENT} />
    </>
  ),
  photo: (
    <>
      <ellipse cx="60" cy="84" rx="40" ry="5" className={cn("fill-current", SOFT)} />
      <rect x="20" y="26" width="80" height="54" rx="8" stroke="currentColor" strokeWidth="2.5" className={FRAME} />
      <circle cx="44" cy="46" r="6" stroke="currentColor" strokeWidth="2.5" className={ACCENT} />
      <path d="M24 74l22-20 14 12 12-10 24 18" stroke="currentColor" strokeWidth="2.5" className={ACCENT} />
    </>
  ),
  people: (
    <>
      <ellipse cx="60" cy="84" rx="40" ry="5" className={cn("fill-current", SOFT)} />
      <circle cx="46" cy="38" r="10" stroke="currentColor" strokeWidth="2.5" className={ACCENT} />
      <path d="M26 78c0-12 9-20 20-20s20 8 20 20" stroke="currentColor" strokeWidth="2.5" className={ACCENT} />
      <circle cx="82" cy="42" r="8" stroke="currentColor" strokeWidth="2.5" className={FRAME} />
      <path d="M72 78c0-10 4-16 12-16s12 6 12 16" stroke="currentColor" strokeWidth="2.5" className={FRAME} />
    </>
  ),
  search: (
    <>
      <ellipse cx="60" cy="84" rx="40" ry="5" className={cn("fill-current", SOFT)} />
      <circle cx="54" cy="44" r="22" stroke="currentColor" strokeWidth="2.5" className={FRAME} />
      <path d="M71 61l20 20" stroke="currentColor" strokeWidth="4" className={ACCENT} />
      <path d="M44 44h20" stroke="currentColor" strokeWidth="2.5" className={ACCENT} />
    </>
  ),
};

export function Illustration({ name, className }: { name: IllustrationName; className?: string }) {
  return <Svg className={className}>{ART[name]}</Svg>;
}

export const ILLUSTRATION_NAMES = Object.keys(ART) as IllustrationName[];
