import { Badge } from "@/components/ui/badge";
import type { RiskLevel } from "@/lib/risk/config";
import { RISK_LABELS } from "@/lib/risk/score";

// Red is for safety flags and the very top of the scale; "high" is amber, so a long list of clients to look at isn't a wall of alarm.
const VARIANT: Record<RiskLevel, "outline" | "secondary" | "destructive"> = { low: "outline", medium: "secondary", high: "secondary", critical: "destructive" };
const HIGH = "bg-amber-500/15 text-amber-900 dark:bg-amber-400/20 dark:text-amber-200";

export function RiskBadge({ level, score }: { level: RiskLevel; score?: number }) {
  return (
    <Badge variant={VARIANT[level]} className={level === "critical" ? "bg-destructive text-white" : level === "high" ? HIGH : undefined}>
      {RISK_LABELS[level]}
      {score !== undefined ? <span className="tabular-nums opacity-80"> · {score}</span> : null}
    </Badge>
  );
}
