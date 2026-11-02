"use client";

import { LifeBuoyIcon, Loader2Icon, PhoneIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { needHelpNow } from "@/lib/actions/honest";
import { MAX_HELP_NOTE, SUPPORT } from "@/lib/honest/constants";

/** Numbers that are always on the screen when someone says they need help. This app is a coaching tool, not a crisis service. */
function Numbers() {
  return (
    <ul className="grid gap-2 text-sm">
      {[SUPPORT.lifeline, SUPPORT.emergency].map((l) => (
        <li key={l.name}>
          <a href={l.tel} className="flex min-h-12 items-center gap-3 rounded-xl border px-4 py-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <PhoneIcon className="size-5 shrink-0 text-primary" aria-hidden />
            <span>
              <span className="font-medium">
                {l.name}: {l.phone}
              </span>
              <span className="block text-xs text-muted-foreground">{l.note}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * "I need help now". Goes straight to the coach, with no waiting for a check-in, and says so. It also shows the real
 * numbers, because a coaching app is not where an emergency should wait for a reply.
 */
export function HelpNowButton({ coachName, className }: { coachName: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const first = coachName.split(/\s+/)[0] || "your coach";

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setSent(false);
          setNote("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className={className ?? "h-12 text-base"}>
          <LifeBuoyIcon aria-hidden /> I need help now
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{sent ? `${first} has been told` : "Need help right now?"}</DialogTitle>
          <DialogDescription>
            {sent
              ? `We sent ${first} a message straight away and let them know it matters. They'll reach out as soon as they can.`
              : `This sends ${first} a message right now. It doesn't wait for your check-in, and they'll be told it's important.`}
          </DialogDescription>
        </DialogHeader>
        {sent ? null : (
          <div className="grid gap-1.5">
            <Label htmlFor="help-note">Want to add a few words? (optional)</Label>
            <Textarea id="help-note" value={note} maxLength={MAX_HELP_NOTE} rows={3} onChange={(e) => setNote(e.target.value)} className="text-base" />
          </div>
        )}
        <div className="grid gap-2">
          <p className="text-sm font-medium">If you or someone else is in danger, or you want to talk to someone now:</p>
          <Numbers />
          <p className="text-xs text-muted-foreground">This app is a coaching tool, not a crisis service, so please don&apos;t wait for a reply in an emergency.</p>
        </div>
        {sent ? (
          <Button type="button" className="h-12 text-base" onClick={() => setOpen(false)}>
            Close
          </Button>
        ) : (
          <Button
            type="button"
            className="h-12 text-base"
            disabled={pending}
            aria-busy={pending}
            onClick={() =>
              start(async () => {
                const res = await callAction(needHelpNow({ note: note.trim() || undefined }));
                if (res) setSent(true);
              })
            }
          >
            {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : null} Send to {first}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
