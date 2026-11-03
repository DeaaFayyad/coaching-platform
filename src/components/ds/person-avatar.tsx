import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

/** A hue from 0 to 359 that is always the same for the same name, so a person keeps their colour everywhere. */
export function hueFor(name: string): number {
  let h = 7;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 360;
}

export function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return `${first}${last}`.toUpperCase();
}

const SIZES = { sm: "size-6 text-micro", md: "size-9 text-caption", lg: "size-12 text-body", xl: "size-16 text-headline" } as const;

/**
 * A person's photo, or their initials on a soft colour taken from their name. The colour pair is chosen for contrast in both
 * themes (dark text on a pale tint in light mode, pale text on a deep tint in dark mode).
 */
export function PersonAvatar({ name, src, size = "md", className }: { name: string; src?: string | null; size?: keyof typeof SIZES; className?: string }) {
  const hue = hueFor(name);
  return (
    <Avatar className={cn(SIZES[size], className)}>
      {src ? <AvatarImage src={src} alt="" /> : null}
      <AvatarFallback
        style={{ "--av-h": hue } as React.CSSProperties}
        className="bg-[hsl(var(--av-h)_55%_90%)] font-semibold text-[hsl(var(--av-h)_55%_22%)] dark:bg-[hsl(var(--av-h)_32%_22%)] dark:text-[hsl(var(--av-h)_70%_88%)]"
      >
        <span aria-hidden>{initialsFor(name)}</span>
        <span className="sr-only">{name}</span>
      </AvatarFallback>
    </Avatar>
  );
}
