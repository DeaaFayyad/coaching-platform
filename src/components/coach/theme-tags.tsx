import { Badge } from "@/components/ui/badge";
import { THEME_LABELS, type Theme } from "@/lib/ai/themes";

/**
 * Small labels for what a client has mentioned in their own recent messages or notes ("Injury or pain", "Sleep"). Found by a
 * fixed word list, shown only to the coach, and only ever a nudge to ask: they say what was mentioned, never what to do.
 */
export function ThemeTags({ themes, className }: { themes: Theme[]; className?: string }) {
  if (themes.length === 0) return null;
  return (
    <span className={className ?? "flex flex-wrap items-center gap-1"} title="Mentioned in their recent messages">
      <span className="sr-only">Mentioned recently:</span>
      {themes.map((t) => (
        <Badge key={t} variant="outline" className="font-normal">
          {THEME_LABELS[t]}
        </Badge>
      ))}
    </span>
  );
}
