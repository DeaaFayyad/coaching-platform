import { BodySection } from "@/components/hub/body-section";
import { ConsistencySection } from "@/components/hub/consistency-section";
import { CoachNoteCard, JourneyHeader, NextMilestoneCard, TimelineSection, WelcomeBack, WinsCard } from "@/components/hub/hub-sections";
import { HubSetupForm } from "@/components/hub/hub-setup";
import { MilestoneCelebration } from "@/components/hub/milestone-celebration";
import { StrengthSection } from "@/components/hub/strength-section";
import { ThenNowCard } from "@/components/hub/then-now-card";
import { TrackOnce } from "@/components/hub/track-once";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HubData } from "@/lib/data/hub";

/**
 * The Progress Hub: the same page for the client and (inside the client's page) the coach. It leads with what the client
 * can control and what mostly goes up, treats weight as a supporting trend, compares a person only with their own past, and
 * never shows a counter that resets (D-121). `basePath` is where the range links point.
 */
export function Hub({ d, basePath }: { d: HubData; basePath: string }) {
  const isClient = d.viewer === "client";
  return (
    <div className="grid gap-5">
      {isClient ? <MilestoneCelebration items={d.unseen} clientId={d.clientId} /> : null}
      <JourneyHeader d={d} />
      {isClient && !d.prefs.isSet ? (
        <Card>
          <CardHeader>
            <CardTitle>Make this page yours</CardTitle>
            <CardDescription>Tell us your goal and what you most want to see. Your coach can see this too, and you can change it any time.</CardDescription>
          </CardHeader>
          <CardContent>
            <HubSetupForm goal={d.prefs.mainGoal} metrics={d.prefs.headline} />
          </CardContent>
        </Card>
      ) : null}
      {d.activity === "lapsed" ? <WelcomeBack d={d} /> : null}
      <ThenNowCard d={d} basePath={basePath} />
      <WinsCard d={d} />
      <StrengthSection d={d} />
      <ConsistencySection d={d} />
      <BodySection d={d} />
      <NextMilestoneCard d={d} />
      <CoachNoteCard d={d} />
      <TimelineSection d={d} />
      <TrackOnce name="hub_viewed" clientId={d.clientId} />
      {d.thenNow.hasAnything ? <TrackOnce name="then_vs_now_viewed" clientId={d.clientId} /> : null}
    </div>
  );
}
