import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { RecipeBuilder } from "@/components/coach/recipe-builder";
import { ActionButton } from "@/components/shared/action-button";
import { requireCoach } from "@/lib/auth/session";
import { rowToRecipe } from "@/lib/data/nutrition";
import { deleteRecipe } from "@/lib/actions/meal-plans";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Recipe" };

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  await requireCoach();
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();
  const { data } = await (await createClient()).from("recipes").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();

  return (
    <div className="max-w-3xl">
      <div className="mb-3 flex items-center justify-between">
        <Link href="/coach/nutrition/recipes" className="inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
          <ArrowLeftIcon className="size-4" aria-hidden /> Recipes
        </Link>
        <ActionButton action={deleteRecipe} fields={{ id }} variant="ghost" confirm={{ title: "Delete this recipe?", description: "Meal plans that use it keep their numbers.", confirmLabel: "Delete" }}>
          Delete recipe
        </ActionButton>
      </div>
      <RecipeBuilder key={id} initial={rowToRecipe(data)} />
    </div>
  );
}
