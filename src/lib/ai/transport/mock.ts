import { plural } from "@/lib/format/plural";
import { parseFacts } from "../prompt-format";
import { detectSentiment, detectThemes } from "../themes";
import type { LlmMessage, LlmRequest, LlmResponse, LlmTransport } from "./types";

/**
 * `AI_PROVIDER=mock`: canned, schema-valid answers with no network and no key, for demos and tests. They are
 * assembled from the FACTS the app sends (so a demo reads sensibly), never from invented content, and pass every
 * guard the real model's answers must pass.
 */
type Facts = Record<string, unknown>;
const facts = (req: LlmRequest): Facts => {
  const first = req.messages.find((m) => m.role === "user") as { content: string } | undefined;
  return (first ? (parseFacts(first.content) as Facts | null) : null) ?? {};
};
const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

const respond = (req: LlmRequest, body: unknown): LlmResponse => ({
  text: JSON.stringify(body),
  toolCalls: [],
  stopReason: "end",
  raw: [{ type: "text", text: JSON.stringify(body) }],
  usage: { inputTokens: 400, outputTokens: 120, cacheReadTokens: 0 },
  // Recorded as itself, so made-up text is never filed (or priced) under a real model's name.
  model: "mock",
});

/** A few of the client's own words from the answers, copied exactly (the mock stands in for a model that quotes). */
function mockQuote(everything: string): string {
  const m = /(?:^|\n)\s*(?:-\s*)?(?:A|Answer)[^:\n]*:\s*([^\n]{12,160})/i.exec(everything);
  return (m?.[1] ?? everything.replace(/\s+/g, " ").slice(0, 80)).trim();
}

function brief(req: LlmRequest): LlmResponse {
  const f = facts(req);
  const name = str(f.firstName, "Your client");
  const scales = arr<{ label: string; value: number; max: number }>(f.scales);
  const flags = arr<string>(f.safetyFlags);
  const everything = (req.messages.find((m) => m.role === "user") as { content: string }).content;
  const wins = scales.filter((s) => s.value >= s.max * 0.7 && !/stress/i.test(s.label)).slice(0, 2).map((s) => `${s.label.replace(/ this week$/i, "")}: strong this week`);
  const struggles = scales.filter((s) => (/stress/i.test(s.label) ? s.value >= s.max * 0.7 : s.value <= s.max * 0.4)).slice(0, 2).map((s) => (/stress/i.test(s.label) ? "Stress was running high" : `${s.label.replace(/ this week$/i, "")}: low this week`));
  return respond(req, {
    headline: `${name}'s check-in is in. Here is what stood out.`,
    wins: wins.length ? wins : ["Sent the check-in on time"],
    struggles,
    needs_attention: flags,
    attention_notes: flags.map((category) => ({ category, quote: mockQuote(everything), why: "Mentions something in their own words that a person should read." })),
    talking_point: flags.length ? null : "Ask how the week felt overall and what would help most next week.",
    themes: detectThemes(everything).slice(0, 3),
    sentiment: detectSentiment([everything]),
  });
}

function riskReason(req: LlmRequest): LlmResponse {
  const f = facts(req);
  const details = arr<{ detail: string }>(f.signals).map((s) => s.detail).filter(Boolean).slice(0, 2);
  return respond(req, { reason: details.length ? `${str(f.firstName, "This client")} is slipping: ${details.join(", and ").replace(/\.$/, "")}.` : `${str(f.firstName, "This client")} has a few small signals adding up.` });
}

function replyDraft(req: LlmRequest): LlmResponse {
  const f = facts(req);
  return respond(req, { draft: `Hi ${str(f.firstName, "there")}, thanks for sending your check-in through. I've read it and I'll get back to you properly shortly. Great effort this week. ${str(f.coachFirstName, "Coach")}` });
}

function digest(req: LlmRequest): LlmResponse {
  const f = facts(req);
  const stats = (f.stats ?? {}) as Record<string, unknown>;
  const sessions = typeof stats.sessionsCompleted === "number" ? stats.sessionsCompleted : null;
  return respond(req, {
    headline: `A steady week, ${str(f.firstName, "there")}. Thanks for staying with it.`,
    wins: sessions !== null ? [`You completed ${sessions} ${sessions === 1 ? "session" : "sessions"}`] : ["You kept showing up"],
    focus: ["Keep the routine going into next week"],
  });
}

function weekStory(req: LlmRequest): LlmResponse {
  const f = facts(req);
  const name = str(f.firstName, "This client");
  const days = (f.dayLogs ?? {}) as { logged?: number; off?: number };
  const patterns = arr<string>(f.patterns);
  const worth = arr<string>(f.worthAskingAbout);
  const done = ((f.training ?? {}) as { sessionsDone?: number }).sessionsDone;
  const parts = [
    typeof done === "number" ? `${name} got ${done} ${done === 1 ? "session" : "sessions"} done this week.` : `${name} sent their check-in.`,
    days.logged ? `They logged how ${days.logged} ${days.logged === 1 ? "day" : "days"} went${days.off ? `, ${days.off} of them off days` : ""}.` : "",
    patterns[0] ?? "",
    worth.length ? "There may be something worth asking about in how the logs and the data line up." : "",
  ];
  return respond(req, { story: parts.filter(Boolean).join(" ") });
}

function clarifyingQuestions(req: LlmRequest): LlmResponse {
  const f = facts(req);
  const patterns = arr<string>(f.patterns);
  const questions = [patterns.length ? "What do you think was behind the harder days this week?" : "How did the week feel overall?", "What would make next week feel easier to keep up with?"];
  return respond(req, { questions });
}

function congratsDraft(req: LlmRequest): LlmResponse {
  const f = facts(req);
  const m = (f.milestone ?? {}) as { title?: string };
  return respond(req, { draft: `${str(f.firstName, "Hey")}, ${m.title ? m.title.toLowerCase() : "great work"}. That is your effort showing up. Proud of you. ${str(f.coachFirstName, "Coach")}` });
}

function recapCaption(req: LlmRequest): LlmResponse {
  const f = facts(req);
  const sessions = typeof f.sessions === "number" ? f.sessions : null;
  const day = typeof f.dayNumber === "number" ? f.dayNumber : null;
  return respond(req, { caption: `${day ? `${plural(day, "day")} in` : "A great month"} with ${str(f.coachFirstName, "your coach")}${sessions !== null ? `: ${sessions} ${sessions === 1 ? "workout" : "workouts"} done` : ""}. That consistency is what builds results.` });
}

/** Plain stand-ins that say nothing the video didn't: enough to see the review-and-approve flow without a key. */
function videoNotes(req: LlmRequest): LlmResponse {
  const f = facts(req);
  const lines = typeof f.lineCount === "number" ? f.lineCount : 1;
  const chapters = [{ line: 1, title: "Opening" }];
  if (lines > 2) chapters.push({ line: Math.ceil(lines / 2), title: "Further in" });
  return respond(req, {
    title: `A review for ${str(f.clientFirstName, "your client")}`,
    summary: ["Your coach talked through your recent training.", "The main points are in the video.", "Reply if anything is unclear."],
    action_items: ["Watch the review", "Send a reply with any questions"],
    chapters,
  });
}

const lastToolResults = (messages: LlmMessage[]) => [...messages].reverse().find((m) => m.role === "tool_results") as Extract<LlmMessage, { role: "tool_results" }> | undefined;

/** Scripted two-step "Ask": look at the risk ranking, then answer citing what came back. */
function ask(req: LlmRequest): LlmResponse {
  const results = lastToolResults(req.messages);
  const call = (name: string, input: unknown): LlmResponse => ({
    text: "",
    toolCalls: [{ id: `mock_${req.messages.length}`, name, input }],
    stopReason: "tool_use",
    raw: [{ type: "tool_use", id: `mock_${req.messages.length}`, name, input }],
    usage: { inputTokens: 500, outputTokens: 60, cacheReadTokens: 0 },
    model: "mock",
  });
  if (!results) return call("getRiskRanking", { limit: 5 });
  const parsed = (() => {
    try {
      return JSON.parse(results.results[0]?.content ?? "{}") as { data?: { rank: number; name: string; score: number; level: string; reason: string }[]; refs?: { kind: "client" | "check_in"; id: string; label: string }[] };
    } catch {
      return {};
    }
  })();
  const rows = parsed.data ?? [];
  const refs = parsed.refs ?? [];
  const answer = rows.length
    ? { could_answer: true, answer_markdown: `Here is who needs a look first:\n\n${rows.slice(0, 3).map((r) => `- **${r.name}** (score ${r.score}, ${r.level}): ${r.reason || "several small signals"}`).join("\n")}`, citations: refs.filter((r) => r.kind === "client").slice(0, 3).map(({ kind, id }) => ({ kind, id })) }
    : { could_answer: false, answer_markdown: "I couldn't find anyone with a risk score to rank yet.", citations: [] };
  return call("submit_answer", answer);
}

export function createMockTransport(): LlmTransport {
  return {
    name: "mock",
    async send(req) {
      switch (req.feature) {
        case "checkin_brief":
          return brief(req);
        case "risk_reason":
          return riskReason(req);
        case "reply_draft":
          return replyDraft(req);
        case "weekly_digest":
          return digest(req);
        case "ask":
          return ask(req);
        case "week_story":
          return weekStory(req);
        case "clarifying_questions":
          return clarifyingQuestions(req);
        case "congrats_draft":
          return congratsDraft(req);
        case "recap_caption":
          return recapCaption(req);
        case "video_summary":
          return videoNotes(req);
      }
    },
  };
}
