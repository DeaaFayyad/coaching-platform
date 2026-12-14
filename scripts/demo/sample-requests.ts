/**
 * A few requests from the demo coach, so the Requests screen has something in each column: two answers to read, two still
 * with the client. Written answers and numbers only (no files). Used by the demo reset and by the screenshots.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, TablesInsert } from "../../src/lib/db/types";
import { DEMO_ACCOUNTS } from "../../src/lib/demo/constants";

type Admin = SupabaseClient<Database>;

interface Sample {
  client: string;
  type: TablesInsert<"coach_requests">["type"];
  title: string;
  instructions: string;
  answer?: string;
  reviewed?: string;
  hoursAgo: number;
}

const SAMPLES: Sample[] = [
  { client: "mia", type: "reflection", title: "How did the new squat depth feel?", instructions: "A sentence or two is plenty.", answer: "Much better. I could feel my glutes working and my knees were fine all session.", hoursAgo: 5 },
  { client: "jack", type: "custom", title: "How is the knee after Tuesday?", instructions: "Tell me how it felt on the stairs the next day.", answer: "A bit stiff in the morning, fine by lunch.", hoursAgo: 30 },
  { client: "liam", type: "weigh_in", title: "Friday morning weigh-in", instructions: "Same scales, before breakfast.", hoursAgo: 20 },
  { client: "priya", type: "form_check_video", title: "Squat form video", instructions: "Side on, hips in frame, your working weight.", hoursAgo: 26 },
  { client: "ben", type: "reflection", title: "What got in the way at the weekend?", instructions: "No wrong answers. It helps me plan around it.", answer: "Two birthdays. I want a plan for eating out.", reviewed: "Makes sense. We'll sort an eating-out plan this week.", hoursAgo: 70 },
];

const must = <T>(what: string, result: { data: T; error: { message: string } | null }): NonNullable<T> => {
  if (result.error || result.data === null || result.data === undefined) throw new Error(`${what}: ${result.error?.message ?? "nothing came back"}`);
  return result.data as NonNullable<T>;
};

/** Removes the sample requests (matched by title, for the demo coach only), with their answers. */
export async function removeSampleRequests(admin: Admin): Promise<void> {
  const coach = must("finding the demo coach", await admin.from("profiles").select("id").eq("email", DEMO_ACCOUNTS.coach).maybeSingle());
  const { error } = await admin.from("coach_requests").delete().eq("coach_id", coach.id).in("title", SAMPLES.map((s) => s.title));
  if (error) throw new Error(`removing the sample requests: ${error.message}`);
}

/** Adds the sample requests. Any left over from an interrupted run are removed first, so running it twice adds nothing. */
export async function seedSampleRequests(admin: Admin): Promise<void> {
  await removeSampleRequests(admin);
  const coach = must("finding the demo coach", await admin.from("profiles").select("id").eq("email", DEMO_ACCOUNTS.coach).maybeSingle());
  const clients = must("finding the demo clients", await admin.from("clients").select("id, email").eq("coach_id", coach.id));
  for (const sample of SAMPLES) {
    const client = clients.find((c) => c.email === `${sample.client}.demo@example.com`);
    if (!client) continue;
    const at = new Date(Date.now() - sample.hoursAgo * 3600 * 1000).toISOString();
    const request = must(
      "adding a sample request",
      await admin.from("coach_requests").insert({ coach_id: coach.id, client_id: client.id, type: sample.type, title: sample.title, instructions: sample.instructions, created_at: at }).select("id").single(),
    );
    if (!sample.answer) continue;
    const answer = must("adding a sample answer", await admin.from("request_submissions").insert({ request_id: request.id, client_id: client.id, kind: "text", body: sample.answer }).select("id").single());
    if (!sample.reviewed) continue;
    const { error } = await admin.from("request_submissions").update({ verdict: "looks_good", review_comment: sample.reviewed, reviewed_at: new Date().toISOString() }).eq("id", answer.id);
    if (error) throw new Error(`reviewing a sample answer: ${error.message}`);
  }
}
