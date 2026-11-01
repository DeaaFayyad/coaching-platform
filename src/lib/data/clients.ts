import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { inviteState, type InviteState } from "@/lib/auth/invite-token";
import type { Database, Enums } from "@/lib/db/types";

export interface ClientListItem {
  id: string;
  full_name: string;
  email: string;
  status: Enums<"client_status">;
  goal_text: string | null;
  goal_type: Enums<"goal_type">;
  start_date: string;
  created_at: string;
  joined: boolean;
  tags: string[];
  renewal_date: string | null;
  /** Latest invite state for clients who haven't joined yet. */
  invite: InviteState | null;
}

/** All of the signed-in coach's clients (RLS scopes it). Coaches have tens, not thousands, so one query is fine. */
export async function listClients(supabase: SupabaseClient<Database>): Promise<ClientListItem[]> {
  const { data: clients, error } = await supabase
    .from("clients")
    .select("id, full_name, email, status, goal_text, goal_type, start_date, created_at, profile_id, client_private(tags, renewal_date)")
    .order("full_name")
    .limit(1000);
  if (error) throw error;

  const unlinked = clients.filter((c) => !c.profile_id).map((c) => c.id);
  const latestInvite = new Map<string, InviteState>();
  if (unlinked.length > 0) {
    const { data: invites, error: inviteError } = await supabase
      .from("invites")
      .select("client_id, accepted_at, revoked_at, expires_at, created_at")
      .in("client_id", unlinked)
      .order("created_at", { ascending: false });
    if (inviteError) throw inviteError;
    for (const inv of invites) if (!latestInvite.has(inv.client_id)) latestInvite.set(inv.client_id, inviteState(inv));
  }

  return clients.map((c) => ({
    id: c.id,
    full_name: c.full_name,
    email: c.email,
    status: c.status,
    goal_text: c.goal_text,
    goal_type: c.goal_type,
    start_date: c.start_date,
    created_at: c.created_at,
    joined: c.profile_id !== null,
    tags: c.client_private?.tags ?? [],
    renewal_date: c.client_private?.renewal_date ?? null,
    invite: c.profile_id ? null : (latestInvite.get(c.id) ?? null),
  }));
}
