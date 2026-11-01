import type { Metadata } from "next";
import Link from "next/link";
import { SoupIcon } from "lucide-react";
import { NewRecipeDialog } from "@/components/coach/nutrition-dialogs";
import { EmptyState } from "@/components/shared/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireCoach } from "@/lib/auth/session";
import { listRecipes } from "@/lib/data/nutrition";
import { recipeTotals } from "@/lib/nutrition/stored-item";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Recipes" };

export default async function RecipesPage() {
  await requireCoach();
  const recipes = await listRecipes(await createClient());
  const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });

  return (
    <div className="grid gap-4">
      <div className="flex justify-end">
        <NewRecipeDialog />
      </div>
      {recipes.length === 0 ? (
        <EmptyState icon={SoupIcon} title="No recipes yet" description="Build a recipe once and drop it into any meal plan." action={<NewRecipeDialog />} />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Recipe</TableHead>
                <TableHead>Per serving</TableHead>
                <TableHead className="hidden sm:table-cell">Servings</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recipes.map((r) => {
                const { perServing } = recipeTotals(r.items, r.servings);
                return (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Link href={`/coach/nutrition/recipes/${r.id}`} className="font-medium underline-offset-4 hover:underline">
                        {r.name}
                      </Link>
                      <div className="text-xs text-muted-foreground">{r.items.length} ingredients</div>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {nf.format(perServing.kcal)} kcal
                      <div className="text-xs text-muted-foreground">
                        P {nf.format(perServing.proteinG)} · C {nf.format(perServing.carbsG)} · F {nf.format(perServing.fatG)}
                      </div>
                    </TableCell>
                    <TableCell className="hidden tabular-nums sm:table-cell">{r.servings}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
