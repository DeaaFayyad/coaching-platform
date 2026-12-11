import "server-only";
import { parseVtt, type Cue } from "@/lib/video/vtt";
import { firstName } from "../names";
import { buildUserMessage, type UntrustedItem } from "../prompt-format";
import { videoSummary } from "../prompts/video-summary";
import type { StructuredRequest } from "../runner-core";
import { aiAvailability, createRuntime, getAiSettings, type CoachAiSettings } from "../runtime";
import { videoSummarySchema, type VideoSummary } from "../schemas";
import { toneViolations } from "../tone";
import { MAX_UNTRUSTED_CHARS, newNonce } from "../untrusted";
import { unavailable, type Db, type FeatureUnavailable } from "./shared";

/** About twenty minutes of speech. Anything past it is left out of the draft (the transcript itself is whole). */
const MAX_PARTS = 16;
/** Room under the untrusted-text limit for the few characters that defusing can add. */
const PART_CHARS = MAX_UNTRUSTED_CHARS - 200;
/** Fewer words than this is nothing to summarise. */
const MIN_WORDS = 15;

/** The transcript as numbered lines in pieces, each of which fits inside the untrusted-text limit. */
export function transcriptParts(cues: Cue[]): { parts: UntrustedItem[]; lineCount: number } {
  const parts: string[] = [];
  let current = "";
  let lineCount = 0;
  for (const [i, cue] of cues.entries()) {
    const line = `[${i + 1}] ${cue.text}`.slice(0, PART_CHARS);
    if (current && current.length + line.length + 1 > PART_CHARS) {
      if (parts.length === MAX_PARTS - 1) break;
      parts.push(current);
      current = "";
    }
    current = current ? `${current}\n${line}` : line;
    lineCount = i + 1;
  }
  if (current) parts.push(current);
  return { parts: parts.map((text, i) => ({ label: `transcript_part_${i + 1}`, text })), lineCount };
}

/** Takes the client's surname out where it is said after their first name, since only first names are ever sent. */
export function withoutSurname(text: string, fullName: string): string {
  const [first, ...rest] = fullName.trim().split(/\s+/).map((part) => part.replace(/[^\p{L}\p{N}'-]/gu, ""));
  if (!first || rest.length === 0) return text;
  return text.replace(new RegExp(`(?<![\\p{L}])(${first})(?:\\s+(?:${rest.filter(Boolean).join("|")}))+(?![\\p{L}])`, "giu"), "$1");
}

/** The request, as data (so tests can run it against any model). */
export function videoSummaryRequest(p: { clientName: string; durationS: number; cues: Cue[]; model: string; clientId: string; videoId: string; fresh?: boolean; nonce?: string }): StructuredRequest<VideoSummary> {
  const cues = p.cues.map((c) => ({ ...c, text: withoutSurname(c.text, p.clientName) }));
  const { parts, lineCount } = transcriptParts(cues);
  const facts = { clientFirstName: firstName(p.clientName), durationSeconds: Math.round(p.durationS), lineCount };
  const spoken = cues.slice(0, lineCount).map((c) => c.text);
  return {
    feature: "video_summary",
    kind: "video_summary",
    clientId: p.clientId,
    subjectKey: `video:${p.videoId}`,
    model: p.model,
    promptVersion: videoSummary.version,
    system: videoSummary.system,
    user: buildUserMessage("Draft the notes for this video.", facts, parts, p.nonce ?? newNonce()),
    schema: videoSummarySchema,
    effort: "low",
    maxTokens: 4000,
    cacheInput: { videoId: p.videoId, facts, spoken },
    // Every number written must have been said (line numbers don't count).
    numbersSource: `${JSON.stringify(facts)}\n${spoken.join("\n")}`,
    extraChecks: (d) => [
      ...toneViolations([d.title, ...d.summary, ...d.action_items].join("\n")),
      ...(d.chapters.some((c) => c.line > lineCount) ? ["a chapter names a transcript line that does not exist"] : []),
    ],
    sourceRefs: [{ kind: "client", id: p.clientId }],
    fresh: p.fresh,
  };
}

/** Each chapter starts where its transcript line does, in order, one to a moment. The times are the code's, never the model's. */
export function chapterTimes(chapters: VideoSummary["chapters"], cues: Cue[]): { start_s: number; title: string }[] {
  const seen = new Set<number>();
  return [...chapters]
    .sort((a, b) => a.line - b.line)
    .flatMap((c) => {
      const cue = cues[c.line - 1];
      if (!cue || seen.has(c.line)) return [];
      seen.add(c.line);
      return [{ start_s: Math.round(cue.start * 100) / 100, title: c.title.slice(0, 80) }];
    });
}

export interface VideoDraft {
  title: string;
  summary: string[];
  actionItems: string[];
  chapters: { start_s: number; title: string }[];
  insightId: string | null;
}

export type VideoSummaryOutcome = { status: "ok"; draft: VideoDraft } | FeatureUnavailable;

/**
 * Drafts a title, summary, action items and chapters for a review the coach recorded, reading with the coach's own session.
 * It saves nothing outside the AI's own records: the caller keeps the draft, hidden from the client until it is approved.
 */
export async function summariseVideo(db: Db, coachId: string, videoId: string, opts: { fresh?: boolean; settings?: CoachAiSettings } = {}): Promise<VideoSummaryOutcome> {
  const { data: video } = await db.from("video_messages").select("id, kind, status, client_id, coach_id, duration_s").eq("id", videoId).maybeSingle();
  if (!video || video.coach_id !== coachId || video.kind === "client_reply" || (video.status !== "ready" && video.status !== "published")) return unavailable("not_found", "There's no review here to summarise.");

  const settings = opts.settings ?? (await getAiSettings(db, coachId));
  const availability = await aiAvailability(db, coachId, video.client_id, settings);
  if (!availability.ok) return unavailable(availability.reason, availability.message);

  const { data: transcript } = await db.from("video_transcripts").select("status, vtt").eq("video_id", videoId).maybeSingle();
  if (transcript?.status !== "ready") return unavailable("not_found", "The transcript isn't ready yet.");
  const cues = parseVtt(transcript.vtt);
  if (cues.reduce((n, c) => n + c.text.split(/\s+/).length, 0) < MIN_WORDS) return unavailable("not_found", "There isn't enough speech in this one to summarise.");

  const rt = createRuntime(db, coachId, settings);
  if (!rt) return unavailable("not_configured", "AI isn't set up on this deployment.");
  const { data: client } = await db.from("clients").select("full_name").eq("id", video.client_id).maybeSingle();
  const out = await rt.runner.structured(videoSummaryRequest({ clientName: client?.full_name ?? "", durationS: Number(video.duration_s ?? 0), cues, model: rt.config.models.main, clientId: video.client_id, videoId, fresh: opts.fresh }));
  if (out.status === "unavailable") return out;

  return {
    status: "ok",
    draft: { title: out.data.title.slice(0, 120), summary: out.data.summary, actionItems: out.data.action_items, chapters: chapterTimes(out.data.chapters, cues), insightId: out.insightId },
  };
}
