import type { Brief } from "@/lib/ai/schemas";

/** What the inbox page tells the AI panel and the draft button, worked out on the server. */
export interface InboxAiProps {
  /** Whether a brief can be generated for this check-in, and if not, why in words. */
  availability: { available: boolean; reason?: string; message?: string };
  /** A brief already stored for this exact check-in, so reopening it costs nothing. */
  stored: { brief: Brief; insightId: string; model: string; rating: -1 | 0 | 1 } | null;
  /** Whether a reply can be drafted (never when something is flagged for the coach's personal attention). */
  canDraft: { ok: boolean; message?: string };
  /** Keyword-matched themes: available with AI off, shown alongside the AI's. */
  ruleThemes: string[];
}
