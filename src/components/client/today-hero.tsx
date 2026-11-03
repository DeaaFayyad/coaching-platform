import { ArrowRightIcon, DumbbellIcon, NotebookPenIcon } from "lucide-react";
import Link from "next/link";
import { StartSessionButton } from "@/components/client/start-session-button";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type TodayHeroState =
  | { kind: "resume"; dayId: string; title: string; subtitle: string }
  | { kind: "start"; dayId: string; title: string; subtitle: string }
  /** No program, or nothing planned: start a workout of their own. */
  | { kind: "empty"; title: string; subtitle: string }
  /** Nothing to train today: the one action is to log the day (or, once logged, to look at progress). */
  | { kind: "log"; title: string; subtitle: string; logged: boolean };

/**
 * The one thing to do now. Today is a stack of cards, and this is the first and biggest: a single large button (start or resume the
 * workout; or log today when there is nothing to train). Every other card on the screen uses a quieter button, so there is never a
 * question about where to tap first. Words are warm and never a debt.
 */
export function TodayHero({ state }: { state: TodayHeroState }) {
  const training = state.kind === "resume" || state.kind === "start" || state.kind === "empty";
  const Icon = training ? DumbbellIcon : NotebookPenIcon;
  return (
    <Card variant="hero" aria-labelledby="today-hero-title" className="gap-4">
      <div className="grid gap-1 px-(--card-spacing)">
        <p className="flex items-center gap-2 text-caption font-medium uppercase tracking-wide text-brand-soft-foreground">
          <Icon className="size-4" aria-hidden /> {state.kind === "resume" ? "Pick up where you left off" : training ? "Today's workout" : "Today"}
        </p>
        <h2 id="today-hero-title" className="text-display tabular-nums">
          {state.title}
        </h2>
        <p className="text-body text-muted-foreground">{state.subtitle}</p>
      </div>
      <div className="grid gap-2 px-(--card-spacing)">
        {state.kind === "resume" || state.kind === "start" ? (
          <StartSessionButton dayId={state.dayId}>{state.kind === "resume" ? "Resume workout" : "Start workout"}</StartSessionButton>
        ) : state.kind === "empty" ? (
          <StartSessionButton>Start a workout</StartSessionButton>
        ) : (
          <Link href={state.logged ? "/client/progress" : "/client/log"} className={cn(buttonVariants(), "h-14 w-full text-base")}>
            {state.logged ? "See your progress" : "Log today"} <ArrowRightIcon aria-hidden />
          </Link>
        )}
        {training ? (
          <Link href="/client/train" className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium underline-offset-4 hover:underline">
            See your week <ArrowRightIcon className="size-4" aria-hidden />
          </Link>
        ) : null}
      </div>
    </Card>
  );
}
