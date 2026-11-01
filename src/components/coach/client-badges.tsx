import { Badge } from "@/components/ui/badge";
import type { InviteState } from "@/lib/auth/invite-token";
import type { Enums } from "@/lib/db/types";

const STATUS_LABEL: Record<Enums<"client_status">, string> = { active: "Active", paused: "Paused", archived: "Archived" };

export function StatusBadge({ status }: { status: Enums<"client_status"> }) {
  const variant = status === "active" ? "default" : status === "paused" ? "secondary" : "outline";
  return <Badge variant={variant}>{STATUS_LABEL[status]}</Badge>;
}

export function InviteBadge({ state }: { state: InviteState | null }) {
  if (!state || state === "accepted") return null;
  if (state === "pending") return <Badge variant="outline">Invited</Badge>;
  return <Badge variant="destructive">{state === "expired" ? "Invite expired" : "Invite revoked"}</Badge>;
}

export const GOAL_LABEL: Record<Enums<"goal_type">, string> = {
  lose: "Lose weight",
  gain: "Gain weight",
  maintain: "Maintain",
  performance: "Performance",
};
