import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import type { ReactionRow } from "@/lib/feedback/spec";

type Db = SupabaseClient<Database>;

export interface SessionCommentView {
  id: string;
  authorRole: "coach" | "client";
  body: string;
  createdAt: string;
  recordId: string | null;
  mine: boolean;
}

export interface SessionFeedback {
  reactions: ReactionRow[];
  comments: SessionCommentView[];
}

/** The reactions and comments on one workout, read as the caller: the client sees their own, their coach sees their client's. */
export async function getSessionFeedback(db: Db, sessionId: string, myProfileId: string): Promise<SessionFeedback> {
  const [reactions, comments] = await Promise.all([
    db.from("session_reactions").select("reaction, record_id, author_id").eq("session_id", sessionId).limit(200),
    db.from("session_comments").select("id, author_id, author_role, body, record_id, created_at").eq("session_id", sessionId).order("created_at").limit(200),
  ]);
  if (reactions.error) throw reactions.error;
  if (comments.error) throw comments.error;
  return {
    reactions: reactions.data.map((r) => ({ reaction: r.reaction, recordId: r.record_id, mine: r.author_id === myProfileId })),
    comments: comments.data.map((c) => ({ id: c.id, authorRole: c.author_role === "coach" ? "coach" : "client", body: c.body, createdAt: c.created_at, recordId: c.record_id, mine: c.author_id === myProfileId })),
  };
}
