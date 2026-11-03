import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { DayTypeControl, WaterTracker } from "@/components/nutrition/day-controls";
import { DiaryMeal } from "@/components/nutrition/diary-meal";
import { FoodDbBanner } from "@/components/nutrition/food-db-banner";
import { CalorieRing, MacroBar } from "@/components/nutrition/macro-widgets";
import { PlanCard } from "@/components/nutrition/plan-card";
import { requireClient } from "@/lib/auth/session";
import { getActivePlan, getDayView, listFavourites, listRecents, listSavedMeals } from "@/lib/data/nutrition";
import { barcodeFeatureEnabled } from "@/lib/env";
import { addDays, formatDMY, isYmd, todayIn, WEEKDAY_NAMES, weekdayMon0 } from "@/lib/format/au";
import { MEALS } from "@/lib/nutrition/types";
import { createClient } from "@/lib/supabase/server";
import { isPlausibleLogDate } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Food" };

const navButton = "flex size-12 items-center justify-center rounded-xl border outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function FoodPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const ctx = await requireClient();
  const today = todayIn(ctx.profile.timezone);
  const { date: dateParam } = await searchParams;
  const date = dateParam && isYmd(dateParam) && isPlausibleLogDate(dateParam, today) && dateParam <= today ? dateParam : today;

  const supabase = await createClient();
  const [day, recents, favourites, savedMeals, plan] = await Promise.all([
    getDayView(supabase, ctx.client.id, date),
    listRecents(supabase, ctx.client.id),
    listFavourites(supabase, ctx.client.id),
    listSavedMeals(supabase, ctx.client.id),
    getActivePlan(supabase, ctx.client.id),
  ]);

  const t = day.targets;
  const total = day.totals.total;
  const label = date === today ? "Today" : date === addDays(today, -1) ? "Yesterday" : `${WEEKDAY_NAMES[weekdayMon0(date)].slice(0, 3)} ${formatDMY(date)}`;
  const planDay = plan ? (plan.days.find((d) => d.day_type === day.dayType) ?? plan.days.find((d) => d.day_type === null) ?? plan.days[0]) : undefined;

  return (
    <div className="grid gap-5">
      <FoodDbBanner role="client" />

      <div className="flex items-center justify-between gap-2">
        <Link href={`/client/food?date=${addDays(date, -1)}`} aria-label="Previous day" className={navButton}>
          <ChevronLeftIcon aria-hidden />
        </Link>
        <h1 className="text-center text-xl font-semibold tracking-tight">{label}</h1>
        {date < today ? (
          <Link href={date === addDays(today, -1) ? "/client/food" : `/client/food?date=${addDays(date, 1)}`} aria-label="Next day" className={navButton}>
            <ChevronRightIcon aria-hidden />
          </Link>
        ) : (
          <span className="size-12" aria-hidden />
        )}
      </div>

      <section aria-label="Daily summary" className="grid gap-4 rounded-2xl border p-4">
        <div className="flex items-center gap-4">
          <CalorieRing eaten={total.kcal} target={t?.kcal ?? null} />
          <div className="grid min-w-0 flex-1 gap-3">
            <MacroBar label="Protein" eaten={total.proteinG} target={t?.proteinG ?? null} minimum />
            <MacroBar label="Carbs" eaten={total.carbsG} target={t?.carbsG ?? null} />
            <MacroBar label="Fat" eaten={total.fatG} target={t?.fatG ?? null} />
          </div>
        </div>
        {t ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{day.dayType === "training" ? "Training day" : "Rest day"} targets</p>
            <DayTypeControl date={date} current={day.dayType} override={day.override} canChoose={day.canChooseDayType} />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{ctx.coachName} hasn&apos;t set your calorie and macro targets yet. You can still log everything.</p>
        )}
      </section>

      <WaterTracker key={`${date}-${day.waterMl}`} date={date} initialMl={day.waterMl} targetMl={day.waterTargetMl} />

      <div className="grid gap-6">
        {MEALS.map((meal) => (
          <DiaryMeal
            key={meal}
            meal={meal}
            date={date}
            entries={day.entries.filter((e) => e.meal === meal)}
            total={day.totals.byMeal[meal]}
            recents={recents}
            favourites={favourites}
            savedMeals={savedMeals}
            barcodeEnabled={barcodeFeatureEnabled()}
          />
        ))}
      </div>

      {plan && planDay ? <PlanCard planId={plan.plan.id} planName={plan.plan.name} day={planDay} date={date} /> : null}
    </div>
  );
}
