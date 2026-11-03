"use client";

import { Loader2Icon, Undo2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { withdrawSubmission } from "@/lib/actions/requests";
import type { ClientRequest } from "@/lib/requests/rules";
import { AnswerPanel, CantChips } from "./answer-panel";
import { useRequestUploads } from "./use-request-uploads";

/** The full-page way to answer a request (the same panel as the sheet). */
export function AnswerDetail({ request }: { request: ClientRequest }) {
  const router = useRouter();
  const uploads = useRequestUploads(() => router.refresh());
  return (
    <div className="grid gap-4">
      <AnswerPanel request={request} uploads={uploads} surface="today" onAnswered={() => router.refresh()} />
      <CantChips requestId={request.id} surface="today" onDone={() => router.push("/client/requests")} />
    </div>
  );
}

/** Take back what you sent, while your coach hasn't looked at it yet. */
export function WithdrawButton({ requestId }: { requestId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() => {
        if (!window.confirm("Take back what you sent? You can send something else after.")) return;
        start(async () => {
          const res = await withdrawSubmission({ request_id: requestId });
          if (!res.ok) return void toast.error(res.message);
          toast.success("Taken back");
          router.refresh();
        });
      }}
    >
      {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Undo2Icon aria-hidden />} Take it back
    </Button>
  );
}
