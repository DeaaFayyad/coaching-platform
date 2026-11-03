import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { excerptAround, type Excerpt } from "@/lib/safety/excerpt";

type Db = SupabaseClient<Database>;

export type FlagSource = "check_in" | "message" | "journal" | "quick_log";
export type FlagVia = "text" | "request" | "ai";

export interface FlagInput {
  id: string;
  clientId: string;
  sourceType: FlagSource;
  sourceId: string;
  matched: string | null;
  via: FlagVia;
  /** For a flag the AI raised: why, and the client's own words it pointed to (checked word for word before being kept). */
  aiReason?: string | null;
  aiExcerpt?: string | null;
}

/** What the coach sees under a flag: where it came from, the words around the match, and where "Open" goes. */
export interface FlagContext {
  /** "Check-in answer: Struggles", "Message", "Shared note" ... */
  where: string;
  /** Only ever text the coach can already read; null when it is sealed, was a request for help, or came from the AI. */
  excerpt: Excerpt | null;
  /** For an AI-detected flag: why the AI listed it, when it said. */
  aiReason: string | null;
  href: string;
  openLabel: string;
}

/**
 * Where "Open" goes for a flag. A flag the client asked for has nothing to open (a private note stays private), so it
 * opens the conversation instead. The flag's id travels in the link, never the matched words.
 */
export function flagHref(f: Pick<FlagInput, "id" | "clientId" | "sourceType" | "sourceId" | "via">): string {
  if (f.via === "request" && (f.sourceType === "journal" || f.sourceType === "quick_log")) return `/coach/messages?client=${f.clientId}`;
  if (f.sourceType === "check_in") return `/coach/inbox?filter=all&open=${f.sourceId}&flag=${f.id}`;
  if (f.sourceType === "message") return `/coach/messages?client=${f.clientId}&message=${f.sourceId}&flag=${f.id}`;
  return `/coach/clients/${f.clientId}?flag=${f.id}#note-${f.sourceId}`;
}

const OPEN_LABEL: Record<FlagSource, string> = { check_in: "Open check-in", message: "Open message", journal: "Open note", quick_log: "Open note" };

/**
 * Reads the source of each flag with the COACH's own session, so the database decides what may be quoted: a note that is
 * still sealed, or one the client kept to themselves, comes back empty and gets no excerpt. Never called with a service
 * client.
 */
export async function loadFlagContext(db: Db, flags: FlagInput[]): Promise<Map<string, FlagContext>> {
  const ids = (type: FlagSource) => flags.filter((f) => f.sourceType === type && f.via !== "request").map((f) => f.sourceId);
  const [answers, messages, journal, quick] = await Promise.all([
    ids("check_in").length ? db.from("check_in_answers").select("check_in_id, question_label, value_text").in("check_in_id", ids("check_in")).eq("question_type", "text").limit(500) : null,
    ids("message").length ? db.from("messages").select("id, body").in("id", ids("message")).limit(100) : null,
    ids("journal").length ? db.from("journal_entries").select("id, body").in("id", ids("journal")).limit(100) : null,
    ids("quick_log").length ? db.from("quick_logs").select("id, note").in("id", ids("quick_log")).limit(100) : null,
  ]);
  for (const r of [answers, messages, journal, quick]) if (r?.error) throw r.error;

  const out = new Map<string, FlagContext>();
  for (const f of flags) {
    const base = { href: flagHref(f), openLabel: OPEN_LABEL[f.sourceType], aiReason: f.via === "ai" ? (f.aiReason ?? null) : null };
    if (f.via === "request") {
      out.set(f.id, { ...base, where: "They asked you to check in with them", excerpt: null, ...(f.sourceType === "message" ? {} : { openLabel: "Message" }) });
      continue;
    }
    if (f.sourceType === "check_in") {
      const mine = (answers?.data ?? []).filter((a) => a.check_in_id === f.sourceId && a.value_text);
      if (f.via === "ai") {
        // The AI's own pointer: the client's words it quoted (already checked word for word when it was saved), found again in
        // the answer so the coach sees them in context. With no stored words there is nothing to quote.
        const words = f.aiExcerpt ?? null;
        const ai = words ? mine.find((a) => excerptAround(a.value_text, words)?.match) : undefined;
        out.set(f.id, {
          ...base,
          where: ai ? `AI-detected, from the check-in answer: ${ai.question_label}` : "AI-detected, from this check-in",
          excerpt: ai ? excerptAround(ai.value_text, words) : words ? { before: "", match: words, after: "" } : null,
        });
        continue;
      }
      // The answer the phrase is in.
      const hit = f.matched ? mine.find((a) => excerptAround(a.value_text, f.matched)?.match) : undefined;
      out.set(f.id, { ...base, where: hit ? `Check-in answer: ${hit.question_label}` : "Check-in", excerpt: hit ? excerptAround(hit.value_text, f.matched) : null });
      continue;
    }
    const text = f.sourceType === "message" ? messages?.data?.find((m) => m.id === f.sourceId)?.body : f.sourceType === "journal" ? journal?.data?.find((j) => j.id === f.sourceId)?.body : quick?.data?.find((q) => q.id === f.sourceId)?.note;
    const label = f.sourceType === "message" ? "Message" : f.sourceType === "journal" ? "Shared note" : "Shared quick log";
    out.set(f.id, text ? { ...base, where: label, excerpt: excerptAround(text, f.matched) } : { ...base, where: `${label}, not open to you yet`, excerpt: null });
  }
  return out;
}
