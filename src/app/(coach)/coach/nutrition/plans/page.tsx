import type { Metadata } from "next";
import Link from "next/link";
import { UtensilsCrossedIcon } from "lucide-react";
import { AssignPlanDialog, NewPlanDialog } from "@/components/coach/nutrition-dialogs";
import { ActionButton } from "@/components/shared/action-button";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { deletePlan, duplicatePlan } from "@/lib/actions/meal-plans";
import { requireCoach } from "@/lib/auth/session";
import { listPlans } from "@/lib/data/nutrition";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Meal plans" };

export default async function PlansPage() {
  await requireCoach();
  const supabase = await createClient();
  const [plans, clients] = await Promise.all([listPlans(supabase), supabase.from("clients").select("id, full_name").neq("status", "archived").order("full_name").limit(1000)]);
  if (clients.error) throw clients.error;
  const templates = plans.filter((p) => p.is_template);
  const assigned = plans.filter((p) => !p.is_template);

  return (
    <div className="grid gap-6">
      <div className="flex justify-end">
        <NewPlanDialog />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Templates</CardTitle>
          <CardDescription>Meal plans are optional. Assigning copies a template to a client.</CardDescription>
        </CardHeader>
        <CardContent>
          {templates.length === 0 ? (
            <EmptyState icon={UtensilsCrossedIcon} title="No meal plans yet" description="Targets work on their own. Add a meal plan when a client wants specific meals." action={<NewPlanDialog />} />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {templates.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        <Link href={`/coach/nutrition/plans/${p.id}`} className="font-medium underline-offset-4 hover:underline">
                          {p.name}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <AssignPlanDialog planId={p.id} planName={p.name} clients={clients.data} />
                          <Link href={`/coach/nutrition/plans/${p.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                            Edit
                          </Link>
                          <ActionButton action={duplicatePlan} fields={{ id: p.id }}>
                            Duplicate
                          </ActionButton>
                          <ActionButton action={deletePlan} fields={{ id: p.id }} variant="ghost" confirm={{ title: `Delete the template "${p.name}"?`, description: "Plans already assigned to clients are not affected.", confirmLabel: "Delete" }}>
                            Delete
                          </ActionButton>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {assigned.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Client plans</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2">
              {assigned.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                  <span>
                    <Link href={`/coach/nutrition/plans/${p.id}`} className="font-medium underline-offset-4 hover:underline">
                      {p.name}
                    </Link>{" "}
                    for{" "}
                    {p.client_id ? (
                      <Link href={`/coach/clients/${p.client_id}?tab=nutrition`} className="underline-offset-4 hover:underline">
                        {p.client_name ?? "client"}
                      </Link>
                    ) : null}
                  </span>
                  <Badge variant={p.status === "active" ? "default" : "outline"}>{p.status === "active" ? "Active" : "Completed"}</Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
