import { notFound } from "next/navigation";
import { BottomNav } from "@/components/client/bottom-nav";
import { RequestsCard } from "@/components/client/requests/requests-card";
import { TodayHero, type TodayHeroState } from "@/components/client/today-hero";
import { NewMilestoneCard, QuickLogCard } from "@/components/honest/today-cards";
import { CalorieRing, MacroBar } from "@/components/nutrition/macro-widgets";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ClientRequest } from "@/lib/requests/rules";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { UtensilsIcon } from "lucide-react";

const STATES: Record<string, TodayHeroState> = {
  start: { kind: "start", dayId: "d1", title: "Upper body A", subtitle: "Upper / Lower · week 3 of 8" },
  resume: { kind: "resume", dayId: "d1", title: "Upper body A", subtitle: "Upper / Lower · week 3 of 8" },
  log: { kind: "log", logged: false, title: "All 4 workouts done this week", subtitle: "Nice work. Log how today went, or take the rest." },
  empty: { kind: "empty", title: "Start a workout", subtitle: "Sam hasn't assigned a program yet. You can still log one of your own." },
};

const REQUESTS: ClientRequest[] = [{ id: "a", type: "photo", title: "Post-workout pump photo", instructions: "A quick photo after your session. Whatever you're comfortable sharing.", exerciseId: null, exerciseLabel: "", exampleUrl: null, dueKind: "no_rush", dueOn: null, reminderMode: "today_screen", repeatUntilDone: false, repeatCap: 3, status: "open", redoReason: "" }];

/** The client's Today screen with made-up data, inside the same centred shell as the real one (soft background, floating tab bar on wide screens). */
export default async function TodayPreview({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  if (process.env.NODE_ENV === "production" || process.env.ENABLE_DEV_PREVIEWS !== "1") notFound();
  const { state = "start" } = await searchParams;
  const hero = STATES[state] ?? STATES.start;
  return (
    <div className="min-h-dvh bg-background md:bg-muted/40">
      <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur md:bg-muted/70">
        <div className="mx-auto flex h-14 max-w-lg items-center gap-2 px-4 font-semibold md:max-w-xl md:px-6">
          <span aria-hidden className="flex size-8 items-center justify-center rounded-lg bg-primary text-sm text-primary-foreground">
            S
          </span>
          <span className="text-sm">Sam Rivera Coaching</span>
        </div>
      </header>
      <main id="main" className="mx-auto grid w-full max-w-lg gap-5 px-4 pb-28 pt-5 md:max-w-xl md:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Hi Mia</h1>
          <p className="text-sm text-muted-foreground">03/11/2026</p>
        </div>
        <TodayHero state={hero} />
        <RequestsCard requests={REQUESTS} today="2026-11-03" coachName="Sam Rivera" />
        <NewMilestoneCard titles={["Four weeks of showing up"]} />
        {hero.kind !== "log" ? <QuickLogCard today={null} coachName="Sam Rivera" secondary /> : null}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UtensilsIcon className="size-5 text-primary" aria-hidden /> Food
            </CardTitle>
            <CardDescription>Training day targets</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="flex items-center gap-4">
              <CalorieRing eaten={1420} target={2350} size={120} />
              <div className="grid min-w-0 flex-1 gap-3">
                <MacroBar label="Protein" eaten={112} target={160} minimum />
                <MacroBar label="Carbs" eaten={140} target={260} />
                <MacroBar label="Fat" eaten={48} target={70} />
              </div>
            </div>
            <Link href="/client/food" className={cn(buttonVariants({ variant: "outline" }), "h-12 text-base")}>
              Log food
            </Link>
          </CardContent>
        </Card>
      </main>
      <BottomNav chatUnread={2} />
    </div>
  );
}
