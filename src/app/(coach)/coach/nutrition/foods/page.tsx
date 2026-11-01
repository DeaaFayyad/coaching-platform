import type { Metadata } from "next";
import { FoodManager } from "@/components/coach/food-manager";
import { requireCoach } from "@/lib/auth/session";
import { listFoods } from "@/lib/data/nutrition";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Foods" };

export default async function FoodsPage() {
  const ctx = await requireCoach();
  const foods = await listFoods(await createClient(), ctx.coach.id);
  return <FoodManager foods={foods} />;
}
