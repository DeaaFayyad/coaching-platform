import { AwardIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDMY } from "@/lib/format/au";
import type { RecapView } from "@/lib/recaps/view";

/** A client's recaps for their coach. For a released one the coach sees a count of shares and nothing else. */
export function ClientRecaps({ firstName, recaps, shares }: { firstName: string; recaps: RecapView[]; shares: Map<string, number> }) {
  if (recaps.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <AwardIcon className="size-5 text-primary" aria-hidden /> Recaps
        </CardTitle>
        <CardDescription>Drafts are released from your Today page. You can see how many times {firstName} has shared one, not what they included or where it went.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          {recaps.map((r) => {
            const n = shares.get(r.id) ?? 0;
            return (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">{r.dayNumber}-day recap</span> <span className="text-muted-foreground">· {formatDMY(r.periodEnd)}</span>
                </span>
                {r.status === "released" ? <Badge variant="secondary">Shared {n} {n === 1 ? "time" : "times"}</Badge> : <Badge variant="outline">Draft</Badge>}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
