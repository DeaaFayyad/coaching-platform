"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { pinNote } from "@/lib/actions/hub";

/** A short personal note from the coach, shown at the top of the client's progress page. Nothing sends until the coach posts it. */
export function PinNoteForm({ clientId, firstName }: { clientId: string; firstName: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          if (await callAction(pinNote({ client_id: clientId, body }), { success: `Posted to ${firstName}'s page` })) {
            setBody("");
            router.refresh();
          }
        });
      }}
    >
      <Label htmlFor="pin-note">Leave {firstName} a note on their progress page</Label>
      <Textarea id="pin-note" value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={280} placeholder="e.g. That squat last week was the best I've seen from you." className="text-base" />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{body.length}/280. Shown until you write another.</span>
        <Button type="submit" size="sm" disabled={pending || body.trim() === ""}>
          Post note
        </Button>
      </div>
    </form>
  );
}
