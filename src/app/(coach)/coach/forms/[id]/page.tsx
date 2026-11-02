import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormBuilder } from "@/components/coach/form-builder";
import { PageHeader } from "@/components/shared/page-header";
import { requireCoach } from "@/lib/auth/session";
import { getForm } from "@/lib/data/checkins";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Edit form" };

export default async function EditFormPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCoach();
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();
  const form = await getForm(await createClient(), id);
  if (!form || form.archived_at) notFound();
  return (
    <>
      <PageHeader title={form.name} description="Changes apply to check-ins sent from now on." />
      <FormBuilder key={form.updated_at} id={form.id} initialName={form.name} initialDescription={form.description} initialQuestions={form.parsed} />
    </>
  );
}
