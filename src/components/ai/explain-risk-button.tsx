"use client";

import { Loader2Icon, SparklesIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { explainRiskAction } from "@/lib/actions/ai";

/** Asks for a one-sentence AI explanation of an already-computed risk score. Only on request: Today never spends tokens by itself. */
export function ExplainRiskButton({ clientId }: { clientId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      className="justify-self-start"
      disabled={pending}
      aria-busy={pending}
      onClick={() =>
        start(async () => {
          const res = await callAction(explainRiskAction({ client_id: clientId }));
          if (!res) return;
          if (res.data.status === "ok") router.refresh();
          else toast.message(res.data.message);
        })
      }
    >
      {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : <SparklesIcon aria-hidden />} Explain in words
    </Button>
  );
}
