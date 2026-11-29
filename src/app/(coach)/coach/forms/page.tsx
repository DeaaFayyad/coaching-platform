import { plural } from "@/lib/format/plural";
import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheckIcon, PlusIcon } from "lucide-react";
import { ActionButton } from "@/components/shared/action-button";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { archiveCheckInForm, createStarterForm, setDefaultCheckInForm } from "@/lib/actions/checkins";
import { requireCoach } from "@/lib/auth/session";
import { listForms } from "@/lib/data/checkins";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Check-in forms" };

export default async function FormsPage() {
  await requireCoach();
  const forms = await listForms(await createClient());

  return (
    <>
      <PageHeader
        title="Check-in forms"
        description="The questions your clients answer. Schedule one per client from their profile."
        actions={
          <Button asChild>
            <Link href="/coach/forms/new">
              <PlusIcon aria-hidden /> New form
            </Link>
          </Button>
        }
      />
      {forms.length === 0 ? (
        <EmptyState
          icon={ClipboardCheckIcon}
          title="No forms yet"
          description="Start with the standard weekly check-in (weight, energy, sleep, stress, plan adherence, pain and a photo) and change it however you like."
          action={
            <ActionButton action={createStarterForm} fields={{}} variant="default" size="default">
              Create the standard form
            </ActionButton>
          }
        />
      ) : (
        <ul className="grid max-w-3xl gap-3">
          {forms.map((f) => (
            <li key={f.id}>
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
                  <div className="grid gap-0.5">
                    <span className="flex items-center gap-2 font-medium">
                      {f.name} {f.is_default ? <Badge variant="secondary">Default</Badge> : null}
                    </span>
                    <span className="text-sm text-muted-foreground">{plural(f.questionCount, "question")}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/coach/forms/${f.id}`}>Edit</Link>
                    </Button>
                    {!f.is_default ? (
                      <ActionButton action={setDefaultCheckInForm} fields={{ id: f.id }}>
                        Make default
                      </ActionButton>
                    ) : null}
                    <ActionButton action={archiveCheckInForm} fields={{ id: f.id }} confirm={{ title: "Archive this form?", description: "Past check-ins keep their questions.", confirmLabel: "Archive" }}>
                      Archive
                    </ActionButton>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
