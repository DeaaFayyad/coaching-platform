"use client";

import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { StudioData } from "@/lib/data/video-studio";
import { formatDMY, formatKg } from "@/lib/format/au";
import { plural } from "@/lib/format/plural";
import type { DataMomentKind } from "@/lib/video/recorder/chapters";

/** The client's week beside the recorder. The chips mark a chapter tied to that number while recording. */
export function StudioPanel({ data, recording, screen, onInsert }: { data: StudioData; recording: boolean; screen: boolean; onInsert(kind: DataMomentKind): void }) {
  /** In a screen recording the coach-only parts stay shut unless the coach opens them knowingly. */
  const [showBrief, setShowBrief] = useState(false);
  const insert = (kind: DataMomentKind, label: string) => (
    <Button type="button" size="sm" variant="outline" disabled={!recording} onClick={() => onInsert(kind)} aria-label={`Insert data moment: ${label}`}>
      <PlusIcon aria-hidden /> {label}
    </Button>
  );
  const change = data.weight.change14;

  return (
    <div className="grid content-start gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Progress</CardTitle>
          <p className="text-sm text-muted-foreground">{recording ? "Tap a chip as you talk about it: your client gets a chapter there." : "While recording, the chips add chapters your client can tap."}</p>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">Weight</p>
              {insert("weight_trend", "Weight trend")}
            </div>
            <p className="text-muted-foreground">
              {data.weight.current === null ? "No weigh-ins yet." : `${formatKg(data.weight.current)}${change === null ? "" : ` · ${change > 0 ? "+" : ""}${formatKg(change)} over 14 days`}`}
            </p>
          </div>
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">Strength, last 4 weeks</p>
              {insert("strength_prs", "Strength PRs")}
            </div>
            {data.records.length === 0 ? (
              <p className="text-muted-foreground">No new records.</p>
            ) : (
              <ul className="grid gap-0.5 text-muted-foreground">
                {data.records.map((r, i) => (
                  <li key={i}>
                    {r.exercise}. {r.text} ({formatDMY(r.on)})
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">This week</p>
              {insert("consistency", "Consistency")}
            </div>
            <p className="text-muted-foreground">
              {data.sessions.planned ? `${data.sessions.done} of ${plural(data.sessions.planned, "session")}` : plural(data.sessions.done, "session")} · food logged {data.foodDays.logged} of {plural(data.foodDays.of, "day")}
            </p>
          </div>
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">Nutrition</p>
              {insert("nutrition", "Nutrition")}
            </div>
            <p className="text-muted-foreground">{data.nutrition ? `Average on logged days: ${data.nutrition.avgKcal} kcal, ${data.nutrition.avgProtein} g protein (${plural(data.nutrition.days, "day")}).` : "No food logged this week."}</p>
          </div>
        </CardContent>
      </Card>

      {data.checkIn ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Check-in for {formatDMY(data.checkIn.dueOn)}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 text-sm">
              {data.checkIn.answers.map((a, i) => (
                <div key={i}>
                  <dt className="text-muted-foreground">{a.label}</dt>
                  <dd className="whitespace-pre-wrap break-words">{a.value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-muted-foreground">No check-in to show.</p>
      )}

      {data.week && (data.week.patterns.length > 0 || data.week.worth.length > 0) ? (
        <Card data-coach-only>
          <CardHeader>
            <CardTitle className="text-base">Their week</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid list-disc gap-1 pl-4 text-sm">
              {[...data.week.patterns, ...data.week.worth].map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {data.brief ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">AI brief (only for you)</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {recording && screen && !showBrief ? (
              <>
                <p className="text-muted-foreground">Hidden while your screen is being recorded.</p>
                <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => setShowBrief(true)}>
                  Show it (it will be in the recording)
                </Button>
              </>
            ) : (
              <>
                <p className="font-medium">{data.brief.headline}</p>
                {data.brief.wins.length > 0 ? <p>Wins: {data.brief.wins.join("; ")}</p> : null}
                {data.brief.struggles.length > 0 ? <p>Struggles: {data.brief.struggles.join("; ")}</p> : null}
                {data.brief.talking_point ? <p>Talking point: {data.brief.talking_point}</p> : null}
              </>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
