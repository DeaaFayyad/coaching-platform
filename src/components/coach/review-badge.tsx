import { AlertTriangleIcon, CheckIcon, CircleDotIcon, FlagIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Enums } from "@/lib/db/types";
import { SAFETY_LABELS, type SafetyCategory } from "@/lib/safety/screen";

export function ReviewBadge({ state, status }: { state: Enums<"check_in_state">; status: Enums<"review_status"> | null }) {
  if (state === "missed") return <Badge variant="destructive">Missed</Badge>;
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
export function FlagBadge({ category }: { category: SafetyCategory }) {
  return (
    <Badge variant="destructive">
      <AlertTriangleIcon aria-hidden /> {SAFETY_LABELS[category]}
    </Badge>
  );
}
