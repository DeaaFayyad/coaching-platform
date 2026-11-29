import { CalendarDaysIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** The client's own week, read back to them at the top of the check-in. Facts only, and nothing here goes to the coach by itself. */
export function WeekSummaryCard({ lines, coachName }: { lines: string[]; coachName: string }) {
  if (lines.length === 0) return null;
  const first = coachName.split(/\s+/)[0];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarDaysIcon className="size-5 text-primary" aria-hidden /> Your week so far
        </CardTitle>
        <CardDescription>This is what the app already knows, so you don&apos;t have to remember it. Tell {first} anything it&apos;s missing.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-1.5 text-sm">
          {lines.map((l, i) => (
            <li key={`${i}-${l}`}>{l}</li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
