import { Badge } from "@/components/ui/badge";
import type { RiskLevel } from "@/lib/risk/config";
import { RISK_LABELS } from "@/lib/risk/score";

const VARIANT: Record<RiskLevel, "outline" | "secondary" | "destructive"> = { low: "outline", medium: "secondary", high: "destructive", critical: "destructive" };

export function RiskBadge({ level, score }: { level: RiskLevel; score?: number }) {
  return (
    <Badge variant={VARIANT[level]} className={level === "critical" ? "bg-destructive text-white" : undefined}>
      {RISK_LABELS[level]}
      {score !== undefined ? <span className="tabular-nums opacity-80"> · {score}</span> : null}
    </Badge>
  );
}
