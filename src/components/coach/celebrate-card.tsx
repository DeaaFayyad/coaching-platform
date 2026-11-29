"use client";

import { Loader2Icon, PartyPopperIcon, SparklesIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AiLabel } from "@/components/ai/ai-bits";
import { ToneHint } from "@/components/ai/tone-hint";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { congratsDraftAction } from "@/lib/actions/ai";
import { celebrateMilestone } from "@/lib/actions/hub";
import { sendMessage } from "@/lib/actions/messages";
import type { CelebrateItem } from "@/lib/data/dashboard";
import { countedTitle } from "@/lib/stats/merge-prs";
import { draftSource } from "@/lib/ai/provenance";
import { formatDMY } from "@/lib/format/au";
import { congratsDraft } from "@/lib/stats/congrats";

/**
 * Recent milestones worth a word. One tap opens a message already written for the coach to change and send; nothing goes
 * until they press Send. "Not now" just clears it from the list.
 */
export function CelebrateCard({ items, aiAvailable = false }: { items: CelebrateItem[]; aiAvailable?: boolean }) {
  const router = useRouter();
  const [active, setActive] = useState<CelebrateItem | null>(null);
  const [text, setText] = useState("");
  /** An AI draft currently offered in the box, so a message sent from it is recorded as AI-assisted. */
  const [aiDraft, setAiDraft] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [drafting, startDrafting] = useTransition();
  if (items.length === 0) return null;

  const open = (m: CelebrateItem) => {
    setActive(m);
    setAiDraft(null);
    setText(congratsDraft(m, m.name.split(/\s+/)[0]));
  };
  const finish = (sent: boolean) => {
    if (!active) return;
    start(async () => {
      const m = active;
      if (sent) {
        const res = await callAction(sendMessage({ client_id: m.clientId, body: text, draft_source: draftSource(aiDraft, text) ?? undefined }));
        if (!res) return;
      }
      await callAction(celebrateMilestone({ client_id: m.clientId, key: m.key, also: m.keys.filter((k) => k !== m.key), sent }));
      toast.success(sent ? "Message sent" : "Cleared");
      setActive(null);
      router.refresh();
    });
  };

  const writeWithAi = () => {
    if (!active) return;
    startDrafting(async () => {
      const res = await callAction(congratsDraftAction({ client_id: active.clientId, key: active.key, fresh: aiDraft !== null }));
      if (!res) return;
      if (res.data.status !== "ok") return void toast.message(res.data.message);
      setAiDraft(res.data.draft);
      setText(res.data.draft);
    });
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <PartyPopperIcon className="size-5 text-primary" aria-hidden /> Milestones to celebrate
          </CardTitle>
          <CardDescription>From the last week. A quick word from you goes a long way.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {items.map((m) => (
              <li key={`${m.clientId}-${m.key}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">{m.name}</span> <span className="text-muted-foreground">· {countedTitle(m.title, m.count)} · {formatDMY(m.achievedOn)}</span>
                </span>
                <span className="flex gap-2">
                  <Button type="button" size="sm" onClick={() => open(m)}>
                    Write a message
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Dialog open={active !== null} onOpenChange={(o) => !o && setActive(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{active ? `Congratulate ${active.name.split(/\s+/)[0]}` : ""}</DialogTitle>
            <DialogDescription>{active?.title}. Change it to sound like you, then send.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="congrats-text">Message</Label>
            <Textarea id="congrats-text" value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={600} className="text-base" />
            <ToneHint text={text} />
            {aiAvailable ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={writeWithAi} disabled={drafting || pending} aria-busy={drafting}>
                  {drafting ? <Loader2Icon className="animate-spin" aria-hidden /> : <SparklesIcon aria-hidden />} {aiDraft ? "Draft again" : "Write it in my voice"}
                </Button>
                {aiDraft ? <AiLabel /> : null}
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => finish(false)} disabled={pending}>
              Not now
            </Button>
            <Button type="button" onClick={() => finish(true)} disabled={pending || text.trim() === ""} aria-busy={pending}>
              Send message
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
