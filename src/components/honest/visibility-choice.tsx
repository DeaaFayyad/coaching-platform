"use client";

import { EyeOffIcon, UsersIcon } from "lucide-react";
import { sealingExplanation, type Visibility } from "@/lib/honest/constants";
import type { ReleaseMode } from "@/lib/honest/release";
import { cn } from "@/lib/utils";

/**
 * Who can read this. The wording is the promise, so it says exactly what happens: shared notes are sealed until the
 * check-in (or open at once, if the coach chose that), and "Just for me" is never seen by the coach or any AI tool.
 */
export function VisibilityChoice({ value, onChange, coachName, release, idPrefix = "vis" }: { value: Visibility; onChange: (v: Visibility) => void; coachName: string; release: ReleaseMode; idPrefix?: string }) {
  const first = coachName.split(/\s+/)[0] || "your coach";
  const options: { v: Visibility; title: string; body: string; Icon: typeof UsersIcon }[] = [
    { v: "coach", title: `Share with ${first}`, body: sealingExplanation(release), Icon: UsersIcon },
    { v: "private", title: "Just for me", body: "Only you can see this. Your coach can't, and no AI tool ever reads it.", Icon: EyeOffIcon },
  ];
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">Who can read this?</legend>
      {options.map(({ v, title, body, Icon }) => {
        const id = `${idPrefix}-${v}`;
        return (
          <div key={v} className={cn("relative flex min-h-14 items-start gap-3 rounded-xl border p-3", value === v && "border-primary bg-primary/5")}>
            <input id={id} type="radio" name={`${idPrefix}-visibility`} checked={value === v} onChange={() => onChange(v)} aria-describedby={`${id}-hint`} className="mt-1 size-5" />
            <div className="grid gap-0.5 text-sm">
              {/* The label's ::after stretches over the whole card, so the entire card is the tap target. */}
              <label htmlFor={id} className="flex cursor-pointer items-center gap-1.5 font-medium after:absolute after:inset-0 after:content-['']">
                <Icon className="size-4" aria-hidden /> {title}
              </label>
              <p id={`${id}-hint`} className="text-xs text-muted-foreground">
                {body}
              </p>
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}
