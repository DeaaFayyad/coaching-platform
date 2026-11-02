import type { Metadata } from "next";
import { FormBuilder } from "@/components/coach/form-builder";
import { PageHeader } from "@/components/shared/page-header";
import { DEFAULT_QUESTIONS } from "@/lib/checkins/defaults";
import { requireCoach } from "@/lib/auth/session";

export const metadata: Metadata = { title: "New form" };

export default async function NewFormPage() {
  await requireCoach();
  return (
    <>
      <PageHeader title="New form" description="Starts from the standard questions. Remove or change anything." />
      <FormBuilder initialName="New check-in form" initialDescription="" initialQuestions={DEFAULT_QUESTIONS} />
    </>
  );
}
