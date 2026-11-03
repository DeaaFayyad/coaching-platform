import { highlightRuns } from "@/lib/safety/excerpt";

/** Text with the given phrases marked, so a coach sees exactly which words a flag came from. */
export function Highlighted({ text, phrases }: { text: string; phrases: (string | null | undefined)[] }) {
  return (
    <>
      {highlightRuns(text, phrases).map((r, i) =>
        r.hit ? (
          <mark key={i} data-flag-match className="rounded bg-amber-200/70 px-0.5 text-foreground dark:bg-amber-400/30">
            {r.text}
          </mark>
        ) : (
          <span key={i}>{r.text}</span>
        ),
      )}
    </>
  );
}
