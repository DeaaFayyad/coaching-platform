import { AlertTriangleIcon, CheckIcon, CircleDotIcon, FlagIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Enums } from "@/lib/db/types";
import { SAFETY_LABELS, type SafetyCategory } from "@/lib/safety/screen";

export function ReviewBadge({ state, status }: { state: Enums<"check_in_state">; status: Enums<"review_status"> | null }) {
  // Missing a check-in is a conversation to have, not an emergency: red is kept for safety flags.
  if (state === "missed") return <Badge variant="secondary">Missed</Badge>;
  if (state === "pending") return <Badge variant="outline">Waiting</Badge>;
  if (status === "reviewed")
    return (
      <Badge variant="outline">
        <CheckIcon aria-hidden /> Reviewed
      </Badge>
    );
  if (status === "needs_follow_up")
    return (
      <Badge variant="secondary">
        <FlagIcon aria-hidden /> Follow up
      </Badge>
    );
  return (
    <Badge>
      <CircleDotIcon aria-hidden /> New
    </Badge>
  );
}

/** Shown next to anything a person should look at personally. The wording is the category's plain label, never advice. */
export function FlagBadge({ category, via = "text" }: { category: SafetyCategory; via?: "text" | "request" | "ai" }) {
  // A client who asked to talk is not labelled with a topic: they told their coach they could use a conversation, nothing more.
  return (
    <>
      <Badge variant="destructive">
        <AlertTriangleIcon aria-hidden /> {via === "request" ? "Asked for a personal check-in" : SAFETY_LABELS[category]}
      </Badge>
      {via === "ai" ? <Badge variant="outline">AI-detected</Badge> : null}
    </>
  );
}
