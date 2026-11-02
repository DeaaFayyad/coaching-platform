import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";

type Db = SupabaseClient<Database>;

export interface NotificationView {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  createdAt: string;
  read: boolean;
}

export async function listNotifications(db: Db, limit = 20): Promise<{ items: NotificationView[]; unread: number }> {
  const [list, unread] = await Promise.all([
    db.from("notifications").select("id, type, title, body, link, created_at, read_at").order("created_at", { ascending: false }).limit(limit),
    db.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  if (list.error) throw list.error;
  if (unread.error) throw unread.error;
  return {
    items: list.data.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, link: n.link, createdAt: n.created_at, read: n.read_at !== null })),
    unread: unread.count ?? 0,
  };
}
