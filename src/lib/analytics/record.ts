import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { EVENT_NAMES } from "@/lib/validation/hub";

export type EventName = (typeof EVENT_NAMES)[number];

/**
 * Our own usage events, in our own database (no third party). The details are small flat values the schema limits to
 * 400 bytes; never anything a person wrote. Best effort: a missed event must never get in anyone's way.
 */
export async function recordEvent(name: EventName, clientId: string | undefined | null, props: Record<string, string | number | boolean> = {}): Promise<void> {
  try {
    const supabase = await createClient();
    await supabase.from("analytics_events").insert({ client_id: clientId ?? null, name, props });
  } catch {
    // intentionally silent
  }
}
