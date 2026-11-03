"use client";

import { CheckIcon, Loader2Icon, RotateCcwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { reviewSubmission, setRequestStatus } from "@/lib/actions/requests";

/** "Looks good" or "Please redo" (with the reason, which the client reads). The client is told, quietly, that you looked. */
export function ReviewForm({ submissionId }: { submissionId: string }) {
  const router = useRouter();
  const uid = useId();
  const [comment, setComment] = useState("");
  const [redo, setRedo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const send = (verdict: "looks_good" | "redo") =>
    start(async () => {
      setError(null);
      const res = await reviewSubmission({ submission_id: submissionId, verdict, comment });
      if (!res.ok) return setError(res.fieldErrors?.comment?.[0] ?? res.message);
      toast.success(verdict === "redo" ? "Asked for another go" : "Marked as looks good");
      router.refresh();
    });

  return (
    <div className="grid gap-3 rounded-2xl border p-4">
      <div className="grid gap-1.5">
        <label htmlFor={`${uid}-c`} className="text-body font-medium">
          Comment <span className="font-normal text-muted-foreground">{redo ? "(what would you like them to redo?)" : "(optional)"}</span>
        </label>
        <Textarea id={`${uid}-c`} value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={500} className="text-base" placeholder={redo ? "Film from the side, with the whole bar in frame." : "Great bar path. Keep the elbows tucked a touch more."} />
      </div>
      {error ? (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-11" disabled={pending} onClick={() => send("looks_good")}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : <CheckIcon aria-hidden />} Looks good
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={pending}
          onClick={() => {
            if (!redo) {
              setRedo(true);
              return;
            }
            send("redo");
          }}
        >
          <RotateCcwIcon aria-hidden /> {redo ? "Send redo request" : "Please redo"}
        </Button>
      </div>
    </div>
  );
}

/** Close a request that is no longer needed, or open it again. */
export function CloseButton({ requestId, closed }: { requestId: string; closed: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await setRequestStatus({ request_id: requestId, status: closed ? "open" : "closed" });
          if (!res.ok) return void toast.error(res.message);
          toast.success(closed ? "Request opened again" : "Request closed");
          router.refresh();
        })
      }
    >
      {closed ? "Open again" : "Close request"}
    </Button>
  );
}
