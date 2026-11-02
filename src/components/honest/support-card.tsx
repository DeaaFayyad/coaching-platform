"use client";

import { PhoneIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { tellCoachSupportNeeded } from "@/lib/actions/honest";
import { supportLines, SUPPORT_HEADINGS, type SupportLevel } from "@/lib/safety/support";

/**
 * Shown straight away, on the client's own screen, when what they wrote suggests they may want more than a coach.
 * It offers real numbers and a person, never advice. For something kept "Just for me" it adds a one-tap way to let the
 * coach know they could use a conversation, which shares that and not what they wrote (D-129).
 */
export function SupportCard({ level, coachName, offer }: { level: Exclude<SupportLevel, null>; coachName: string; offer?: { source: "journal" | "quick_log"; id: string } }) {
  const [told, setTold] = useState(false);
  const [pending, start] = useTransition();
  const heading = SUPPORT_HEADINGS[level];
  const first = coachName.split(/\s+/)[0] || "Your coach";
  return (
    <section aria-labelledby="support-title" role="alert" className="grid gap-3 rounded-2xl border border-primary/40 bg-primary/5 p-4">
      <div className="grid gap-1">
        <h2 id="support-title" className="text-lg font-semibold">
          {heading.title}
        </h2>
        <p className="text-sm">{heading.body}</p>
      </div>
      <ul className="grid gap-2">
        {supportLines(level).map((l) => (
          <li key={l.name}>
            <a href={l.tel} className="flex min-h-14 items-center gap-3 rounded-xl border bg-background px-4 py-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <PhoneIcon className="size-5 shrink-0 text-primary" aria-hidden />
              <span className="grid">
                <span className="font-medium">
                  {l.name}: <span className="text-lg">{l.phone}</span>
                </span>
                <span className="text-xs text-muted-foreground">{l.note}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      {offer ? (
        told ? (
          <p className="text-sm font-medium">{first} knows you could use a conversation. They can&apos;t read what you wrote.</p>
        ) : (
          <div className="grid gap-1.5">
            <Button
              type="button"
              variant="outline"
              className="h-12 text-base"
              disabled={pending}
              aria-busy={pending}
              onClick={() =>
                start(async () => {
                  const res = await callAction(tellCoachSupportNeeded(offer));
                  if (res) setTold(true);
                })
              }
            >
              Let {first} know
            </Button>
            <p className="text-xs text-muted-foreground">This only tells them you could use a conversation. What you wrote stays just yours.</p>
          </div>
        )
      ) : null}
    </section>
  );
}
