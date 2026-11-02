"use client";

import { Loader2Icon, SparklesIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { generateDigests } from "@/lib/actions/digests";

export function GenerateDigestsButton({ weekLabel }: { weekLabel: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      disabled={pending}
      aria-busy={pending}
      onClick={() =>
        start(async () => {
          const res = await callAction(generateDigests({}));
          if (!res) return;
          const { created, existing, quiet } = res.data;
          toast.success(created > 0 ? `Prepared ${created} draft${created === 1 ? "" : "s"}` : existing > 0 ? "Already prepared for that week" : quiet > 0 ? "A quiet week: nothing to summarise" : "No active clients to summarise");
          router.refresh();
        })
      }
    >
      {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : <SparklesIcon aria-hidden />} Prepare week of {weekLabel}
    </Button>
  );
}
