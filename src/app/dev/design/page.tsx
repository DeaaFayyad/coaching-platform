import { notFound } from "next/navigation";
import { DumbbellIcon, FlameIcon, ScaleIcon, TrophyIcon } from "lucide-react";
import { Sparkline } from "@/components/charts/sparkline";
import { BrandScope } from "@/components/ds/brand-scope";
import { ChartFrame } from "@/components/ds/chart-frame";
import { ILLUSTRATION_NAMES } from "@/components/ds/illustrations";
import { ListGroup, ListRow } from "@/components/ds/list-row";
import { PersonAvatar } from "@/components/ds/person-avatar";
import { ProgressRing } from "@/components/ds/progress-ring";
import { SkeletonCard, SkeletonList, SkeletonStat, SkeletonText } from "@/components/ds/skeletons";
import { StatTile } from "@/components/ds/stat-tile";
import { StickyActionBar } from "@/components/ds/sticky-action-bar";
import { CalorieRing, MacroBar } from "@/components/nutrition/macro-widgets";
import { EmptyState } from "@/components/shared/empty-state";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isHexColour } from "@/lib/brand/contrast";
import { DemoInteractive } from "./demo-interactive";

// Whole class names, so Tailwind can see them.
const SWATCHES = [
  ["background", "bg-background"],
  ["card", "bg-card"],
  ["muted", "bg-muted"],
  ["primary", "bg-primary"],
  ["brand-soft", "bg-brand-soft"],
  ["success", "bg-success"],
  ["warning", "bg-warning"],
  ["info", "bg-info"],
  ["destructive", "bg-destructive"],
] as const;
const TYPE = [
  ["display", "text-display", "Week 14 with Jordan"],
  ["title", "text-title", "Today's workout"],
  ["headline", "text-headline", "Then and now"],
  ["body", "text-body", "A steady week. Two sessions, protein on target, sleep a bit short."],
  ["caption", "text-caption", "Last 12 weeks, Monday at the top"],
  ["micro", "text-micro", "UPDATED 04/11/2026"],
  ["stat", "text-stat", "162,000"],
] as const;

/**
 * Every part of the design system on one page, in the current theme, with made-up data: for looking at it in a browser and for
 * the screenshots in docs/ui. Add `?brand=%232563eb` to see another coach's colour. Off unless ENABLE_DEV_PREVIEWS=1.
 */
export default async function DesignPreview({ searchParams }: { searchParams: Promise<{ brand?: string }> }) {
  if (process.env.NODE_ENV === "production" || process.env.ENABLE_DEV_PREVIEWS !== "1") notFound();
  const { brand } = await searchParams;
  return (
    <BrandScope colour={brand && isHexColour(brand) ? brand : undefined} className="app-backdrop min-h-dvh">
      <main className="mx-auto grid max-w-3xl gap-8 bg-background px-4 py-6 md:my-6 md:rounded-3xl md:shadow-pop">
        <header className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-display">Design system</h1>
            <p className="text-body text-muted-foreground">Tokens and components, in the current theme and brand.</p>
          </div>
          <ThemeToggle size="icon-lg" />
        </header>

        <section aria-labelledby="colour" className="grid gap-3">
          <h2 id="colour" className="text-headline">
            Colour
          </h2>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {SWATCHES.map(([name, cls]) => (
              <li key={name} className="grid gap-1 text-caption">
                <span className={`h-12 rounded-xl ring-1 ring-foreground/10 ${cls}`} aria-hidden />
                {name}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Badge>Default</Badge>
            <Badge variant="soft">Brand tint</Badge>
            <Badge variant="secondary">Secondary</Badge>
            <Badge variant="outline">Outline</Badge>
            <Badge variant="success">On track</Badge>
            <Badge variant="warning">Watch</Badge>
            <Badge variant="info">New</Badge>
            <Badge variant="destructive">Needs a person</Badge>
          </div>
        </section>

        <section aria-labelledby="type" className="grid gap-3">
          <h2 id="type" className="text-headline">
            Type scale
          </h2>
          <ul className="grid gap-2">
            {TYPE.map(([name, cls, sample]) => (
              <li key={name} className="grid gap-0.5 border-b pb-2 last:border-0">
                <span className="text-micro text-muted-foreground">{name}</span>
                <span className={cls}>{sample}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="cards" className="grid gap-3">
          <h2 id="cards" className="text-headline">
            Cards and buttons
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["default", "raised", "soft", "outline", "hero"] as const).map((v) => (
              <Card key={v} variant={v} interactive={v === "raised"}>
                <CardHeader>
                  <CardTitle>{v[0].toUpperCase() + v.slice(1)} card</CardTitle>
                  <CardDescription>For {v === "hero" ? "the one card that matters most" : "everyday content"}.</CardDescription>
                </CardHeader>
                <CardContent className="flex gap-2">
                  <Button className="h-11">Start workout</Button>
                  <Button variant="outline" className="h-11">
                    Later
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section aria-labelledby="stats" className="grid gap-3">
          <h2 id="stats" className="text-headline">
            Stat tiles, rings and bars
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile icon={ScaleIcon} label="Weight" value="76.9" unit="kg" delta={{ text: "0.6 kg in two weeks", direction: "down", good: true }} spark={[80, 79.4, 79.6, 78.8, 78.1, 77.6, 76.9]} />
            <StatTile icon={DumbbellIcon} label="Workouts" value="54" hint="since you started" />
            <StatTile icon={TrophyIcon} label="Best lift" value="86.4" unit="kg" delta={{ text: "+36.4 kg since day 1", direction: "up", good: true }} />
            <StatTile icon={FlameIcon} label="Calories" value="2,143" unit="kcal" delta={{ text: "143 kcal above target", direction: "up" }} />
          </div>
          <div className="flex flex-wrap items-center gap-6 rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
            <CalorieRing eaten={1620} target={2000} />
            <CalorieRing eaten={2143} target={2000} size={120} />
            <ProgressRing value={3} max={4} size={96} stroke={9} label="3 of 4 sessions this week">
              <span className="text-xl font-semibold">3/4</span>
              <span className="text-micro text-muted-foreground">sessions</span>
            </ProgressRing>
            <div className="grid min-w-48 flex-1 gap-3">
              <MacroBar label="Protein" eaten={186} target={140} minimum />
              <MacroBar label="Carbs" eaten={210} target={240} />
              <MacroBar label="Fat" eaten={78} target={65} />
            </div>
          </div>
        </section>

        <section aria-labelledby="charts" className="grid gap-3">
          <h2 id="charts" className="text-headline">
            Chart frame
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <ChartFrame title="Body weight" subtitle="7-day average" value="76.9" unit="kg" summary="Down 3.3 kg since 03/08/2026." legend={[{ label: "7-day average", swatch: "bg-primary" }]} height={96}>
              <Sparkline values={[80, 79.4, 79.6, 78.8, 78.1, 77.6, 76.9]} width={280} height={96} className="w-full text-primary" fill />
            </ChartFrame>
            <ChartFrame title="Waist" summary="No measurements yet." empty={{ title: "No measurements yet", description: "Add one to see a trend." }} />
          </div>
        </section>

        <section aria-labelledby="lists" className="grid gap-3">
          <h2 id="lists" className="text-headline">
            List rows and avatars
          </h2>
          <ListGroup label="Clients">
            <ListRow leading={<PersonAvatar name="Mia Thompson" />} title="Mia Thompson" subtitle="Day 99 · 4 of 4 sessions" trailing={<Badge variant="success">On track</Badge>} href="#" />
            <ListRow leading={<PersonAvatar name="Olivia Brown" />} title="Olivia Brown" subtitle="Day 105 · last active 9 days ago" trailing={<Badge variant="warning">Watch</Badge>} href="#" />
            <ListRow leading={<PersonAvatar name="Noah Kelly" size="lg" />} title="Noah Kelly" subtitle="Day 88" trailing="Quiet" selected />
          </ListGroup>
        </section>

        <section aria-labelledby="interactive" className="grid gap-3">
          <h2 id="interactive" className="text-headline">
            Segmented control, sheet, toasts, confetti
          </h2>
          <DemoInteractive />
        </section>

        <section aria-labelledby="loading" className="grid gap-3">
          <h2 id="loading" className="text-headline">
            Loading
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <SkeletonStat />
            <SkeletonCard />
            <SkeletonList rows={3} />
            <SkeletonText lines={4} />
          </div>
        </section>

        <section aria-labelledby="empty" className="grid gap-3">
          <h2 id="empty" className="text-headline">
            Empty states
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {ILLUSTRATION_NAMES.map((name) => (
              <EmptyState key={name} illustration={name} title={`Nothing here yet (${name})`} description="Say what is missing and what to do about it." action={<Button variant="outline">Do it</Button>} />
            ))}
          </div>
        </section>

        <StickyActionBar>
          <Button className="h-12 w-full text-base sm:w-auto">Start workout</Button>
        </StickyActionBar>
      </main>
    </BrandScope>
  );
}
