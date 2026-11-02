import type { Metadata } from "next";
import { AskPanel } from "@/components/ai/ask-panel";
import { PageHeader } from "@/components/shared/page-header";
import { aiAvailability } from "@/lib/ai/runtime";
import { requireCoach } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Ask" };

/** Questions run a tool loop against the coach's data, so allow the server action time to finish. */
export const maxDuration = 120;

export default async function AskPage() {
  const ctx = await requireCoach();
  const availability = await aiAvailability(await createClient(), ctx.coach.id);
  return (
    <>
      <PageHeader title="Ask" description="Ask a question about your clients in plain English. Answers come from your own data, with sources." />
      <AskPanel available={availability.ok} unavailableMessage={availability.ok ? undefined : availability.message} />
    </>
  );
}
