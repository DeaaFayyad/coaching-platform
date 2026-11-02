"use client";

import { AwardIcon, Loader2Icon, SparklesIcon } from "lucide-react";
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
import { recapCaptionAiAction } from "@/lib/actions/ai";
import { discardRecap, releaseRecap, saveRecapCaption } from "@/lib/actions/recaps";
import { cardLines, periodLabel } from "@/lib/recaps/lines";
import { DEFAULT_SHARE, type RecapView } from "@/lib/recaps/view";

type Item = RecapView & { clientName: string };

/**
 * Recap drafts at day 30, 60, 90 and then each month. The numbers are the app's and can't be edited; the caption is the coach's
 * to reword. Nothing reaches the client until the coach releases it, and the coach never sees what a client puts on a card.
 */
export function RecapsDueCard({ items, aiAvailable = false }: { items: Item[]; aiAvailable?: boolean }) {
  const router = useRouter();
  const [active, setActive] = useState<Item | null>(null);
  const [caption, setCaption] = useState("");
  const [aiCaption, setAiCaption] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [drafting, startDrafting] = useTransition();
  if (items.length === 0) return null;

  const open = (r: Item) => {
    setActive(r);
    setCaption(r.caption);
    setAiCaption(r.captionAi ? r.caption : null);
  };
  const aiAssisted = aiCaption !== null && caption.trim().length > 0;

  const run = (kind: "release" | "discard" | "save") =>
    start(async () => {
      if (!active) return;
      if (kind !== "discard") {
        const saved = await callAction(saveRecapCaption({ id: active.id, caption, ai_assisted: aiAssisted }));
        if (!saved) return;
      }
      if (kind === "release") {
        if (!(await callAction(releaseRecap({ id: active.id })))) return;
        toast.success("Released. They've been told.");
      } else if (kind === "discard") {
        if (!(await callAction(discardRecap({ id: active.id })))) return;
        toast.success("Discarded");
      } else toast.success("Saved");
      if (kind !== "save") setActive(null);
      router.refresh();
    });

  const writeWithAi = () =>
    startDrafting(async () => {
      if (!active) return;
      const res = await callAction(recapCaptionAiAction({ id: active.id, fresh: aiCaption !== null }));
      if (!res) return;
      if (res.data.status !== "ok") return void toast.message(res.data.message);
      setAiCaption(res.data.caption);
      setCaption(res.data.caption);
    });

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AwardIcon className="size-5 text-primary" aria-hidden /> Recaps due
          </CardTitle>
          <CardDescription>A look back at a month, ready for you to word and release. Nothing goes to a client until you do.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {items.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">{r.clientName}</span> <span className="text-muted-foreground">· {r.dayNumber}-day recap</span>
                </span>
                <Button type="button" size="sm" onClick={() => open(r)}>
                  Review
                </Button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Dialog open={active !== null} onOpenChange={(o) => !o && setActive(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{active ? `${active.clientName.split(/\s+/)[0]}'s ${active.dayNumber}-day recap` : ""}</DialogTitle>
            <DialogDescription>{active?.stats ? periodLabel(active.stats) : ""}. The numbers come from their own data and can&apos;t be changed. The caption is yours.</DialogDescription>
          </DialogHeader>
          {active?.stats ? (
            <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-3 text-sm">
              {cardLines(active.stats, { ...DEFAULT_SHARE, weight: false }).map((l) => (
                <div key={l.key}>
                  <dt className="text-xs text-muted-foreground">{l.label}</dt>
                  <dd className="text-lg font-semibold tabular-nums">{l.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">The stored numbers couldn&apos;t be read. Discard this one; a new draft will not be made for the same month.</p>
          )}
          <div className="grid gap-2">
            <Label htmlFor="recap-caption">Caption</Label>
            <Textarea id="recap-caption" value={caption} onChange={(e) => setCaption(e.target.value)} rows={4} maxLength={400} className="text-base" />
            <ToneHint text={caption} />
            <div className="flex flex-wrap items-center gap-2">
              {aiAvailable ? (
                <Button type="button" variant="outline" size="sm" onClick={writeWithAi} disabled={drafting || pending} aria-busy={drafting}>
                  {drafting ? <Loader2Icon className="animate-spin" aria-hidden /> : <SparklesIcon aria-hidden />} {aiCaption ? "Write it again" : "Write it in my voice"}
                </Button>
              ) : null}
              {aiCaption ? <AiLabel /> : null}
              <span className="ml-auto text-xs text-muted-foreground">{caption.length}/400</span>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => run("discard")} disabled={pending}>
              Discard
            </Button>
            <Button type="button" variant="outline" onClick={() => run("save")} disabled={pending || caption.trim() === ""}>
              Save
            </Button>
            <Button type="button" onClick={() => run("release")} disabled={pending || caption.trim() === "" || !active?.stats} aria-busy={pending}>
              Release to {active?.clientName.split(/\s+/)[0]}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
