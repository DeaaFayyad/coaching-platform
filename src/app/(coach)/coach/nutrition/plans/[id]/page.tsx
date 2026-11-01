import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { PlanBuilder } from "@/components/coach/plan-builder";
import { requireCoach } from "@/lib/auth/session";
import { getPlan, listRecipes, loadTargetRows } from "@/lib/data/nutrition";
import { targetsFor } from "@/lib/nutrition/day-type";
import { todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Meal plan" };

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireCoach();
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();

  const supabase = await createClient();
  const plan = await getPlan(supabase, id);
  if (!plan) notFound();

  const [recipes, clientRes] = await Promise.all([
    listRecipes(supabase),
    plan.plan.client_id ? supabase.from("clients").select("id, full_name").eq("id", plan.plan.client_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const client = clientRes.data;

  // For a client's own plan, show how each day compares with their targets.
  let targets: Parameters<typeof PlanBuilder>[0]["targets"];
  if (client) {
    const rows = await loadTargetRows(supabase, client.id);
    const today = todayIn(ctx.profile.timezone);
    const pick = (t: "training" | "rest") => {
      const r = targetsFor(rows, t, today);
      return r ? { kcal: r.kcal, proteinG: r.proteinG, carbsG: r.carbsG, fatG: r.fatG } : undefined;
    };
    targets = { training: pick("training"), rest: pick("rest") };
  }

  return (
    <div className="max-w-3xl">
      <Link href="/coach/nutrition/plans" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
        <ArrowLeftIcon className="size-4" aria-hidden /> Meal plans
      </Link>
      <PlanBuilder key={id} initial={plan} recipes={recipes} targets={targets} clientName={client?.full_name ?? null} />
    </div>
  );
}
