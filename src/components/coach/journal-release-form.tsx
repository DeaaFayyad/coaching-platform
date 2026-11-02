"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { setJournalRelease } from "@/lib/actions/honest";

type Mode = "at_check_in" | "immediately";

const OPTIONS: { value: Mode; title: string; body: string }[] = [
  { value: "at_check_in", title: "When they send their check-in (recommended)", body: "Clients write more honestly when a note isn't read the moment it is written. You read everything they shared as part of the check-in." },
  { value: "immediately", title: "As soon as they write it", body: "You see shared notes and quick logs straight away. Clients are told this on their own screens." },
];

/** When this coach can read what clients choose to share. "Just for me" notes are never readable either way. */
export function JournalReleaseForm({ current }: { current: Mode }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(current);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await callAction(setJournalRelease({ journal_release: mode }), { success: "Saved" });
          if (res) router.refresh();
        });
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">When can you read what a client shares with you?</legend>
        {OPTIONS.map((o) => {
          const id = `release-${o.value}`;
          return (
            <div key={o.value} className="relative flex min-h-14 items-start gap-3 rounded-xl border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
              <input id={id} type="radio" name="journal-release" checked={mode === o.value} onChange={() => setMode(o.value)} aria-describedby={`${id}-hint`} className="mt-1 size-5" />
              <div className="grid gap-0.5 text-sm">
                <label htmlFor={id} className="cursor-pointer font-medium after:absolute after:inset-0 after:content-['']">
                  {o.title}
                </label>
                <p id={`${id}-hint`} className="text-xs text-muted-foreground">
                  {o.body}
                </p>
              </div>
            </div>
          );
        })}
      </fieldset>
      <Button type="submit" className="w-fit" disabled={pending || mode === current} aria-busy={pending}>
        Save
      </Button>
    </form>
  );
}
