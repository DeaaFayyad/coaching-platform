import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { themesAcross, type Theme } from "@/lib/ai/themes";
import type { Database, Tables } from "@/lib/db/types";

type Db = SupabaseClient<Database>;

import { ATTACHMENT_BUCKET } from "./messages-constants";

export { ATTACHMENT_BUCKET };
const SIGNED_URL_SECONDS = 600;
const RECENT_FOR_PREVIEW = 400;

/** The one thread for a coach and client pair, created on the first message. Returns null if the caller may not create it. */
export async function ensureThread(db: Db, coachId: string, clientId: string): Promise<string | null> {
  const existing = await db.from("threads").select("id").eq("client_id", clientId).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return existing.data.id;
  const created = await db.from("threads").insert({ coach_id: coachId, client_id: clientId }).select("id").single();
  if (created.error?.code === "23505") return (await db.from("threads").select("id").eq("client_id", clientId).single()).data?.id ?? null;
  if (created.error) throw created.error;
  return created.data.id;
}

/** How far back a client's messages are read for the small theme tags. */
export const THEME_DAYS = 14;

export interface ThreadSummary {
  clientId: string;
  clientName: string;
  threadId: string | null;
  lastMessageAt: string | null;
  /** Short preview for the list. Shown only inside the app, behind sign-in. */
  preview: string;
  /** Messages from the client that the coach has not read. */
  unread: number;
  /** What the client has mentioned in the last two weeks of their own messages (labels for the coach, never advice). */
  themes: Theme[];
}

/** Every active client with their conversation state, unread first and then most recent. */
export async function listThreads(db: Db): Promise<ThreadSummary[]> {
  const [clients, threads, recent, unread] = await Promise.all([
    db.from("clients").select("id, full_name").neq("status", "archived").order("full_name").limit(500),
    db.from("threads").select("id, client_id, last_message_at").limit(500),
    db.from("messages").select("client_id, body, attachment_path, sender_role, created_at").order("created_at", { ascending: false }).limit(RECENT_FOR_PREVIEW),
    db.from("messages").select("client_id").eq("sender_role", "client").is("read_at", null).limit(5000),
  ]);
  if (clients.error) throw clients.error;
  if (threads.error) throw threads.error;
  if (recent.error) throw recent.error;
  if (unread.error) throw unread.error;

  const threadByClient = new Map(threads.data.map((t) => [t.client_id, t]));
  const lastByClient = new Map<string, (typeof recent.data)[number]>();
  for (const m of recent.data) if (!lastByClient.has(m.client_id)) lastByClient.set(m.client_id, m);
  const unreadBy = new Map<string, number>();
  for (const m of unread.data) unreadBy.set(m.client_id, (unreadBy.get(m.client_id) ?? 0) + 1);

  const since = new Date(Date.now() - THEME_DAYS * 86_400_000).toISOString();
  const textsBy = new Map<string, string[]>();
  for (const m of recent.data) if (m.sender_role === "client" && m.body && m.created_at >= since) textsBy.set(m.client_id, [...(textsBy.get(m.client_id) ?? []), m.body]);

  const rows = clients.data.map((c): ThreadSummary => {
    const last = lastByClient.get(c.id);
    const prefix = last?.sender_role === "coach" ? "You: " : "";
    return {
      clientId: c.id,
      clientName: c.full_name,
      threadId: threadByClient.get(c.id)?.id ?? null,
      lastMessageAt: threadByClient.get(c.id)?.last_message_at ?? null,
      preview: last ? `${prefix}${last.body ? last.body.slice(0, 80) : "Photo"}` : "",
      unread: unreadBy.get(c.id) ?? 0,
      themes: themesAcross(textsBy.get(c.id) ?? []),
    };
  });
  return rows.sort((a, b) => b.unread - a.unread || (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? "") || a.clientName.localeCompare(b.clientName));
}

export interface MessageView {
  id: string;
  fromMe: boolean;
  senderRole: "coach" | "client";
  body: string;
  attachmentUrl: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface Conversation {
  threadId: string | null;
  clientId: string;
  messages: MessageView[];
}

export async function toViews(db: Db, rows: Tables<"messages">[], mySide: "coach" | "client"): Promise<MessageView[]> {
  const paths = rows.map((m) => m.attachment_path).filter((p): p is string => !!p);
  const urls = new Map<string, string>();
  if (paths.length > 0) {
    const { data } = await db.storage.from(ATTACHMENT_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
    data?.forEach((d, i) => {
      if (d.signedUrl) urls.set(paths[i], d.signedUrl);
    });
  }
  return rows.map((m) => ({
    id: m.id,
    fromMe: m.sender_role === mySide,
    senderRole: m.sender_role,
    body: m.body,
    attachmentUrl: m.attachment_path ? (urls.get(m.attachment_path) ?? null) : null,
    createdAt: m.created_at,
    readAt: m.read_at,
  }));
}

/** The latest messages in a conversation, oldest first. */
export async function getConversation(db: Db, clientId: string, mySide: "coach" | "client", limit = 100): Promise<Conversation> {
  const [thread, messages] = await Promise.all([
    db.from("threads").select("id").eq("client_id", clientId).maybeSingle(),
    db.from("messages").select("*").eq("client_id", clientId).order("created_at", { ascending: false }).limit(limit),
  ]);
  if (thread.error) throw thread.error;
  if (messages.error) throw messages.error;
  return { threadId: thread.data?.id ?? null, clientId, messages: await toViews(db, [...messages.data].reverse(), mySide) };
}

/** Messages the signed-in person has not read yet (the other side's). */
export async function unreadMessageCount(db: Db, mySide: "coach" | "client"): Promise<number> {
  const { count, error } = await db
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("sender_role", mySide === "coach" ? "client" : "coach")
    .is("read_at", null);
  if (error) throw error;
  return count ?? 0;
}
