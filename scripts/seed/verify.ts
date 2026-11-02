import type { IdentityResult } from "./identity";
import type { SeedContext } from "./types";

/** Tables that must hold rows for the demo clients (or the coach) after a seed, and what they're for. */
const MUST_HAVE: {
  table: string;
  by: "client_id" | "coach_id" | "recipient_id";
  what: string;
}[] = [
  { table: "programs", by: "client_id", what: "training programs" },
  { table: "workout_sessions", by: "client_id", what: "workout history" },
  { table: "personal_records", by: "client_id", what: "personal records" },
  { table: "food_log_entries", by: "client_id", what: "food logs" },
  { table: "body_metrics", by: "client_id", what: "weigh-ins" },
  { table: "progress_photos", by: "client_id", what: "progress photos" },
  { table: "habits", by: "client_id", what: "habits" },
  { table: "habit_logs", by: "client_id", what: "habit logs" },
  { table: "quick_logs", by: "client_id", what: "quick logs" },
  { table: "journal_entries", by: "client_id", what: "notes" },
  { table: "hub_preferences", by: "client_id", what: "hub settings" },
  { table: "recaps", by: "client_id", what: "recaps" },
  { table: "analytics_events", by: "client_id", what: "usage events" },
  { table: "check_in_forms", by: "coach_id", what: "check-in forms" },
  { table: "check_ins", by: "client_id", what: "check-ins" },
  { table: "check_in_answers", by: "client_id", what: "check-in answers" },
  { table: "messages", by: "client_id", what: "messages" },
  { table: "notifications", by: "recipient_id", what: "notifications" },
];

/**
 * Counts what the seed wrote and returns the areas that came out empty. A seed that stops half way used to look like
 * success from the app's point of view (Today said "never logged" for everyone); now the script says so.
 */
export async function verifySeed(
  { admin }: SeedContext,
  identity: IdentityResult,
): Promise<{ counts: Record<string, number>; empty: string[] }> {
  const clientIds = Object.values(identity.clients).map((c) => c.clientId);
  const recipients = [
    identity.coachId,
    ...Object.values(identity.clients).map((c) => c.profileId),
  ];
  const counts: Record<string, number> = {};
  const empty: string[] = [];
  for (const m of MUST_HAVE) {
    const ids =
      m.by === "client_id"
        ? clientIds
        : m.by === "coach_id"
          ? [identity.coachId]
          : recipients;
    const { count, error } = await admin
      .from(m.table as "check_ins")
      .select("*", { count: "exact", head: true })
      .in(m.by as "client_id", ids);
    if (error) throw new Error(`verifying ${m.table}: ${error.message}`);
    counts[m.what] = count ?? 0;
    if (!count) empty.push(m.what);
  }
  return { counts, empty };
}
