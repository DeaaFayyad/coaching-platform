"use client";

import { ClipboardListIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { callAction } from "@/components/shared/call-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { logPlanMeal } from "@/lib/actions/diary";
import type { PlanDay } from "@/lib/data/nutrition";
import { mealTypeFromName } from "@/lib/nutrition/meal-name";
import { MEAL_LABEL } from "@/lib/nutrition/types";
import { planDayLabel } from "@/lib/nutrition/day-label";
import { amountText } from "@/lib/nutrition/portions";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });

/** The coach's plan for today's day type, with one-tap "log this meal". Pass `readOnly` for the coach's view. */
export function PlanCard({ planId, planName, day, date, readOnly = false }: { planId: string; planName: string; day: PlanDay; date: string; readOnly?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardListIcon className="size-5 text-primary" aria-hidden /> {planName}
        </CardTitle>
        <CardDescription>
          {planDayLabel(day.name, day.day_type)}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {day.meals.length === 0 ? <p className="text-sm text-muted-foreground">No meals planned for this day yet.</p> : null}
        {day.meals.map((m) => {
          const kcal = m.items.reduce((a, i) => a + i.kcal, 0);
          return (
            <div key={m.id} className="grid gap-2 rounded-xl border p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium">{m.name}</p>
                <Badge variant="outline" className="tabular-nums">
                  {nf.format(kcal)} kcal
                </Badge>
              </div>
              {m.items.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing planned.</p>
              ) : (
                <ul className="grid gap-0.5 text-sm text-muted-foreground">
                  {m.items.map((i) => (
                    <li key={i.id}>
                      {i.name} · {amountText({ quantity: i.quantity, unit: i.unit, portionLabel: i.portion_label, portionCount: i.portion_count })}
                    </li>
                  ))}
                </ul>
              )}
              {!readOnly && m.items.length > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const meal = mealTypeFromName(m.name);
                      const res = await callAction(logPlanMeal({ plan_id: planId, day_id: day.id, meal_id: m.id, date, meal }));
                      if (res) {
                        toast.success(`Logged to ${MEAL_LABEL[meal]}`);
                        router.refresh();
                      }
                    })
                  }
                >
                  Log this meal
                </Button>
              ) : null}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
