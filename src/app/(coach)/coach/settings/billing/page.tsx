import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon, CreditCardIcon } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { requireCoach } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Plan and billing" };

export default async function BillingPage() {
  await requireCoach();
  return (
    <>
      <Link href="/coach/settings" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
        <ArrowLeftIcon className="size-4" aria-hidden /> Settings
      </Link>
      <PageHeader title="Plan and billing" />
      <EmptyState
        icon={CreditCardIcon}
        title="Billing isn't set up yet"
        description="There's nothing to pay and no features are locked. Pricing will be a single simple plan, in AUD, with every feature included."
        className="max-w-2xl"
      />
    </>
  );
}
