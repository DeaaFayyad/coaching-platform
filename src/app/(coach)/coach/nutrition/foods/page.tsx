import type { Metadata } from "next";
import { FoodManager, type BuiltInFood } from "@/components/coach/food-manager";
import { requireCoach } from "@/lib/auth/session";
import { listFoods } from "@/lib/data/nutrition";
import { PLACEHOLDER_FOODS } from "@/lib/nutrition/providers/placeholder-data";
import { createClient } from "@/lib/supabase/server";

const BUILT_IN: BuiltInFood[] = PLACEHOLDER_FOODS.map((p) => ({
  id: p.id,
  name: p.name,
  serving_size: p.servingSize,
  serving_unit: p.unit,
  kcal: p.kcal,
  protein_g: p.proteinG,
  carbs_g: p.carbsG,
  fat_g: p.fatG,
  fibre_g: p.fibreG ?? null,
  sugar_g: p.sugarG ?? null,
  portions: p.portions,
}));

export const metadata: Metadata = { title: "Foods" };

export default async function FoodsPage() {
  const ctx = await requireCoach();
  const foods = await listFoods(await createClient(), ctx.coach.id);
  return <FoodManager foods={foods} builtIn={BUILT_IN} />;
}
