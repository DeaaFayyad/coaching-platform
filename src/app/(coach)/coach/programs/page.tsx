import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardListIcon } from "lucide-react";
import { AssignProgramDialog, NewProgramDialog } from "@/components/coach/program-dialogs";
import { ActionButton } from "@/components/shared/action-button";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { deleteProgram, duplicateProgram, endProgram } from "@/lib/actions/programs";
import { requireCoach } from "@/lib/auth/session";
import { listPrograms } from "@/lib/data/training";
import { formatDMY, localDate, todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Programs" };

export default async function ProgramsPage() {
  const ctx = await requireCoach();
  const supabase = await createClient();
  const tz = ctx.profile.timezone;
  const [programs, clientsRes] = await Promise.all([
    listPrograms(supabase),
    supabase.from("clients").select("id, full_name").neq("status", "archived").order("full_name").limit(1000),
  ]);
  if (clientsRes.error) throw clientsRes.error;

  const templates = programs.filter((p) => p.is_template);
  const assigned = programs
    .filter((p) => !p.is_template)
    .sort((a, b) => Number(b.status === "active") - Number(a.status === "active") || b.updated_at.localeCompare(a.updated_at));
  const today = todayIn(tz);
  const updated = (iso: string) => formatDMY(localDate(iso, tz));

  return (
    <>
      <PageHeader title="Programs" description="Build templates once, assign them to clients." actions={<NewProgramDialog />} />

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Templates</CardTitle>
            <CardDescription>Assigning copies a template to a client, so later edits never change what they&apos;re already doing.</CardDescription>
          </CardHeader>
          <CardContent>
            {templates.length === 0 ? (
              <EmptyState icon={ClipboardListIcon} title="No templates yet" description="Create your first program, then assign it to a client." action={<NewProgramDialog label="Create a program" />} />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead className="hidden sm:table-cell">Weeks</TableHead>
                      <TableHead className="hidden md:table-cell">Updated</TableHead>
                      <TableHead>
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {templates.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>
                          <Link href={`/coach/programs/${p.id}`} className="font-medium underline-offset-4 hover:underline">
                            {p.name}
                          </Link>
                          {p.description ? <div className="max-w-md truncate text-xs text-muted-foreground">{p.description}</div> : null}
                        </TableCell>
                        <TableCell className="hidden tabular-nums sm:table-cell">{p.weeks}</TableCell>
                        <TableCell className="hidden tabular-nums md:table-cell">{updated(p.updated_at)}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <AssignProgramDialog programId={p.id} programName={p.name} clients={clientsRes.data} defaultStart={today} />
                            <Link href={`/coach/programs/${p.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                              Edit
                            </Link>
                            <ActionButton action={duplicateProgram} fields={{ program_id: p.id }}>
                              Duplicate
                            </ActionButton>
                            <ActionButton action={deleteProgram} fields={{ program_id: p.id }} variant="ghost" confirm={{ title: `Delete the template "${p.name}"?`, description: "Programs already assigned to clients are not affected.", confirmLabel: "Delete" }}>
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

        <Card>
          <CardHeader>
            <CardTitle>Client programs</CardTitle>
            <CardDescription>Each client&apos;s own copy. Edits you make here show up for them straight away.</CardDescription>
          </CardHeader>
          <CardContent>
            {assigned.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing assigned yet. Assign a template above and it will appear here.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Program</TableHead>
                      <TableHead>Client</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="hidden sm:table-cell">Started</TableHead>
                      <TableHead>
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {assigned.map((p) => (
                      <TableRow key={p.id} className={cn(p.status !== "active" && "opacity-70")}>
                        <TableCell>
                          <Link href={`/coach/programs/${p.id}`} className="font-medium underline-offset-4 hover:underline">
                            {p.name}
                          </Link>
                        </TableCell>
                        <TableCell>
                          {p.client_id ? (
                            <Link href={`/coach/clients/${p.client_id}`} className="underline-offset-4 hover:underline">
                              {p.client_name ?? "Client"}
                            </Link>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <Badge variant={p.status === "active" ? "default" : "outline"}>{p.status === "active" ? "Active" : p.status === "completed" ? "Completed" : "Cancelled"}</Badge>
                        </TableCell>
                        <TableCell className="hidden tabular-nums sm:table-cell">{formatDMY(p.start_date)}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Link href={`/coach/programs/${p.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                              Edit
                            </Link>
                            <ActionButton action={duplicateProgram} fields={{ program_id: p.id, name: `${p.name} (template)` }}>
                              Save as template
                            </ActionButton>
                            {p.status === "active" ? (
                              <ActionButton action={endProgram} fields={{ program_id: p.id, outcome: "completed" }} variant="ghost" confirm={{ title: `Mark ${p.client_name ?? "this client"}'s program as complete?`, confirmLabel: "Mark complete", cancelLabel: "Not yet", destructive: false }}>
                                End
                              </ActionButton>
                            ) : null}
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
      </div>
    </>
  );
}
