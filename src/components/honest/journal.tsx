"use client";

import { EyeOffIcon, Loader2Icon, LockIcon, UsersIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { deleteJournalEntry, saveJournalEntry } from "@/lib/actions/honest";
import { formatDateTime } from "@/lib/format/au";
import { JOURNAL_THEME_LABELS, JOURNAL_THEMES, MAX_JOURNAL, type JournalTheme, type Visibility } from "@/lib/honest/constants";
import { canStillEdit, type ReleaseMode } from "@/lib/honest/release";
import type { SupportLevel } from "@/lib/safety/support";
import { ChipGroup } from "./choice-group";
import { SupportCard } from "./support-card";
import { VisibilityChoice } from "./visibility-choice";

export interface EntryView {
  id: string;
  body: string;
  visibility: Visibility;
  themes: JournalTheme[];
  createdAt: string;
  released: boolean;
}

const THEME_OPTIONS = JOURNAL_THEMES.map((t) => ({ value: t, label: JOURNAL_THEME_LABELS[t] }));

/** Write a note for your coach (sealed until your check-in) or just for yourself. Also used to edit one. */
export function JournalComposer({ coachName, release, entry, onDone }: { coachName: string; release: ReleaseMode; entry?: EntryView; onDone?: () => void }) {
  const router = useRouter();
  const [body, setBody] = useState(entry?.body ?? "");
  const [visibility, setVisibility] = useState<Visibility>(entry?.visibility ?? "coach");
  const [themes, setThemes] = useState<JournalTheme[]>(entry?.themes ?? []);
  const [pending, start] = useTransition();
  const [support, setSupport] = useState<{ level: Exclude<SupportLevel, null>; offer?: { source: "journal"; id: string } } | null>(null);
  const first = coachName.split(/\s+/)[0] || "your coach";

  function save() {
    start(async () => {
      const res = await callAction(saveJournalEntry({ id: entry?.id, body, visibility, themes }), { success: entry ? "Note updated" : visibility === "private" ? "Saved, just for you" : `Saved for ${first}` });
      if (!res) return;
      if (res.data.support) setSupport({ level: res.data.support, offer: visibility === "private" ? { source: "journal", id: res.data.id } : undefined });
      if (!entry) {
        setBody("");
        setThemes([]);
      }
      router.refresh();
      if (!res.data.support) onDone?.();
    });
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (body.trim()) save();
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor={`journal-body-${entry?.id ?? "new"}`} className="text-base">
          {entry ? "Edit your note" : "What's on your mind?"}
        </Label>
        <Textarea id={`journal-body-${entry?.id ?? "new"}`} value={body} maxLength={MAX_JOURNAL} rows={5} onChange={(e) => setBody(e.target.value)} className="min-h-32 text-base" placeholder="Wins, worries, what happened this week, anything you want your coach to know" />
        <p className="flex justify-between text-xs text-muted-foreground">
          <span>Tip: tap the microphone on your keyboard to say it out loud.</span>
          <span>
            {body.length}/{MAX_JOURNAL}
          </span>
        </p>
      </div>

      <div className="grid gap-2">
        <Label className="text-sm font-medium">Tag it (optional)</Label>
        <ChipGroup label="Themes" options={THEME_OPTIONS} value={themes} onChange={setThemes} max={4} />
      </div>

      <VisibilityChoice value={visibility} onChange={setVisibility} coachName={coachName} release={release} idPrefix={`journal-${entry?.id ?? "new"}`} />

      {support ? <SupportCard level={support.level} coachName={coachName} offer={support.offer} /> : null}

      <div className="flex gap-3">
        <Button type="submit" className="h-12 flex-1 text-base" disabled={!body.trim() || pending} aria-busy={pending}>
          {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : null} {entry ? "Save changes" : "Save note"}
        </Button>
        {entry ? (
          <Button type="button" variant="outline" className="h-12" onClick={onDone}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function StatusBadge({ entry, release }: { entry: EntryView; release: ReleaseMode }) {
  if (entry.visibility === "private") {
    return (
      <Badge variant="outline" className="gap-1">
        <EyeOffIcon className="size-3.5" aria-hidden /> Just for me
      </Badge>
    );
  }
  if (entry.released) {
    return (
      <Badge variant="secondary" className="gap-1">
        <UsersIcon className="size-3.5" aria-hidden /> {release === "immediately" ? "Shared with your coach" : "Your coach can read this"}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="gap-1">
      <LockIcon className="size-3.5" aria-hidden /> Sealed until you send your check-in
    </Badge>
  );
}

/** Your own notes, newest first. Each says plainly who can read it; shared ones can be changed until your coach could have read them. */
export function JournalList({ entries, coachName, release }: { entries: EntryView[]; coachName: string; release: ReleaseMode }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const now = new Date();

  if (entries.length === 0) return <p className="text-sm text-muted-foreground">Nothing here yet. Whatever you write will show up here, with a note of who can read it.</p>;

  return (
    <ul className="grid gap-3">
      {entries.map((e) => {
        const editable = e.visibility === "private" || canStillEdit({ createdAt: e.createdAt, now, released: e.released });
        return (
          <li key={e.id} className="grid gap-2 rounded-xl border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <time dateTime={e.createdAt} className="text-sm text-muted-foreground">
                {formatDateTime(e.createdAt)}
              </time>
              <StatusBadge entry={e} release={release} />
            </div>
            {editing === e.id ? (
              <JournalComposer coachName={coachName} release={release} entry={e} onDone={() => setEditing(null)} />
            ) : (
              <>
                <p className="whitespace-pre-wrap break-words text-sm">{e.body}</p>
                {e.themes.length > 0 ? <p className="text-xs text-muted-foreground">{e.themes.map((t) => JOURNAL_THEME_LABELS[t]).join(" · ")}</p> : null}
                {editable ? (
                  confirming === e.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm">Delete this note for good?</span>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={pending}
                        onClick={() =>
                          start(async () => {
                            const res = await callAction(deleteJournalEntry({ id: e.id }), { success: "Deleted" });
                            setConfirming(null);
                            if (res) router.refresh();
                          })
                        }
                      >
                        Yes, delete
                      </Button>
                      <Button type="button" variant="outline" size="sm" onClick={() => setConfirming(null)}>
                        Keep it
                      </Button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => setEditing(e.id)}>
                        Edit
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(e.id)}>
                        Delete
                      </Button>
                    </div>
                  )
                ) : (
                  <p className="text-xs text-muted-foreground">{coachName.split(/\s+/)[0]} has been able to read this, so it&apos;s part of the record now. You can always add a new note.</p>
                )}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
