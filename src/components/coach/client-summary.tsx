import { plural } from "@/lib/format/plural";
import { RiskBadge } from "@/components/coach/risk-badge";
import { Card, CardContent } from "@/components/ui/card";
import { agoLabel, type ClientOverview } from "@/lib/data/overview-model";
import { formatDMY, type YMD } from "@/lib/format/au";

const kg = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });
const signed = (v: number) => `${v > 0 ? "+" : ""}${kg.format(v)}`;

function Tile({ label, children, hint }: { label: string; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-base font-semibold leading-tight">{children}</dd>
      {hint ? <dd className="text-xs text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}

/** A short read of how the week is going, at the top of the Overview tab. Plain words, neutral colours. */
export function ClientSummary({ o, today, firstName }: { o: ClientOverview; today: YMD; firstName: string }) {
  const check = o.lastCheckIn;
  return (
    <Card>
      <CardContent className="pt-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 lg:grid-cols-6" aria-label={`${firstName} at a glance`}>
          <Tile
            label="Last check-in"
            hint={check ? `due ${formatDMY(check.dueOn)}` : undefined}
          >
            {!check ? "None yet" : check.state === "submitted" && check.submittedOn ? `Sent ${agoLabel(check.submittedOn, today)}` : check.state === "missed" ? "Missed" : "Waiting"}
          </Tile>
          <Tile label="Sessions this week" hint={o.sessions.planned === null ? "no active program" : undefined}>
            {o.sessions.planned === null ? o.sessions.done : `${o.sessions.done} of ${o.sessions.planned}`}
          </Tile>
          <Tile label="Food logged" hint="last 7 days">
            {o.foodDays.logged} of {plural(o.foodDays.of, "day")}
          </Tile>
          <Tile label="Weight" hint={o.weight.lastOn ? `last ${formatDMY(o.weight.lastOn)}` : undefined}>
            {o.weight.current === null ? "No weigh-ins" : (
              <>
                {kg.format(o.weight.current)} kg
                {o.weight.change14 !== null ? <span className="block text-xs font-normal text-muted-foreground">{signed(o.weight.change14)} kg over 2 weeks</span> : null}
              </>
            )}
          </Tile>
          <Tile label="Last message" hint={o.lastMessage ? (o.lastMessage.fromClient ? `from ${firstName}` : "from you") : undefined}>
            {o.lastMessage ? agoLabel(o.lastMessage.on, today) : "None yet"}
          </Tile>
          <Tile label="Risk" hint={o.risk?.reason || undefined}>
            {o.risk ? <RiskBadge level={o.risk.level as "low" | "medium" | "high" | "critical"} score={o.risk.score} /> : "Not scored yet"}
          </Tile>
        </dl>
      </CardContent>
    </Card>
  );
}
