import { z } from "zod";
import type { CitationRef } from "./guards";
import { displayNames } from "./names";
import type { ToolOutput } from "./runner-core";
import { THEMES, detectThemes, type Theme } from "./themes";
import type { LlmTool } from "./transport/types";
import { wrapUntrusted } from "./untrusted";
import { toWireSchema } from "./wire";

/**
 * The fixed, read-only tool set behind "Ask your data" (D-096). The model can only call these, with validated
 * arguments, against a data source that already belongs to the signed-in coach (their own session, so row-level
 * security means another coach's client is simply not found) and already leaves out clients with AI switched off.
 * Results carry ids so answers can be cited; anything a client wrote is wrapped as untrusted.
 */
export const MAX_ROWS = 20;
export const MAX_TOOL_CALLS = 6;

export interface AskClient {
  id: string;
  fullName: string;
  status: string;
  goal: string | null;
  startDate: string;
}
export interface AskOverview {
  latestWeightKg: number | null;
  risk: { score: number; level: string; reason: string } | null;
  lastCheckIn: { id: string; dueOn: string; state: string; reviewStatus: string | null } | null;
  lastClientMessageOn: string | null;
}
export interface AskRecentCheckIn {
  id: string;
  dueOn: string;
  state: string;
  scales: { label: string; value: number }[];
  texts: string[];
}

/** Everything the tools can see. The real one is backed by the coach's Supabase session (ask-data.ts). */
export interface AskData {
  /** Active, non-archived clients, minus any with AI switched off. */
  clients(): Promise<AskClient[]>;
  overview(clientId: string): Promise<AskOverview>;
  missedCheckIns(sinceDays: number): Promise<{ checkInId: string; clientId: string; dueOn: string }[]>;
  weightTrend(clientId: string): Promise<{ points: { date: string; kg: number }[]; change7: number | null; change14: number | null; current: number | null }>;
  adherence(clientId: string, days: number): Promise<{ daysInPeriod: number; daysLogged: number; adherencePct: number | null }>;
  riskRanking(limit: number): Promise<{ clientId: string; score: number; level: string; reason: string }[]>;
  recentCheckIns(clientId: string, limit: number): Promise<AskRecentCheckIn[]>;
  checkInsWithText(sinceDays: number): Promise<{ id: string; clientId: string; dueOn: string; texts: string[] }[]>;
}

const clientId = z.uuid();
const SCHEMAS = {
  listClients: z.object({}),
  getClientOverview: z.object({ client_id: clientId }),
  getMissedCheckIns: z.object({ since_days: z.number().int().min(1).max(60) }),
  getWeightTrend: z.object({ client_id: clientId }),
  getAdherence: z.object({ client_id: clientId, days: z.number().int().min(7).max(28) }),
  getRiskRanking: z.object({ limit: z.number().int().min(1).max(10) }),
  searchThemes: z.object({ theme: z.enum(THEMES), since_days: z.number().int().min(1).max(60) }),
  getRecentCheckIns: z.object({ client_id: clientId, limit: z.number().int().min(1).max(4) }),
};
type ToolName = keyof typeof SCHEMAS;

const DESCRIPTIONS: Record<ToolName, string> = {
  listClients: "List the coach's clients (first names, status, goal, start date, id). Use it to find a client's id.",
  getClientOverview: "One client at a glance: latest weight, current risk score and reason, latest check-in, days since they last messaged.",
  getMissedCheckIns: "Check-ins clients did not send in the last N days.",
  getWeightTrend: "A client's recent weigh-ins and the 7 and 14 day change in their smoothed weight.",
  getAdherence: "A client's food-logging and adherence over the last N days (7 to 28).",
  getRiskRanking: "The clients most likely to slip away, highest score first, each with the reason the rules gave.",
  searchThemes: `Find recent check-ins where clients wrote about a theme (${THEMES.join(", ")}). Returns short quotes.`,
  getRecentCheckIns: "A client's most recent check-ins with their scores and written answers (up to 4).",
};

export const ASK_TOOLS: LlmTool[] = (Object.keys(SCHEMAS) as ToolName[]).map((name) => ({ name, description: DESCRIPTIONS[name], inputSchema: toWireSchema(SCHEMAS[name]) }));

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const failed = (message: string): ToolOutput => ({ content: JSON.stringify({ error: message }), refs: [], numbers: "", isError: true });

export function createExecutor(data: AskData, nonce: string) {
  const labels = new Map<string, string>();
  let roster: Promise<{ clients: AskClient[]; names: Map<string, string> }> | undefined;
  const loadRoster = () => (roster ??= data.clients().then((clients) => ({ clients, names: displayNames(clients.map((c) => ({ id: c.id, fullName: c.fullName }))) })));

  /** Wraps rows and refs into one result. Numbers are taken from the data with ids removed, so digits inside a UUID never count as "numbers the tool returned". */
  const done = (rows: unknown, refs: CitationRef[], labelOf: (r: CitationRef) => string): ToolOutput => {
    for (const r of refs) labels.set(`${r.kind}:${r.id.toLowerCase()}`, labelOf(r));
    return { content: JSON.stringify({ data: rows, refs: refs.map((r) => ({ ...r, label: labelOf(r) })) }), refs, numbers: JSON.stringify(rows).replace(UUID, "") };
  };

  async function run(name: ToolName, args: never): Promise<ToolOutput> {
    const { clients, names } = await loadRoster();
    const byId = new Map(clients.map((c) => [c.id.toLowerCase(), c]));
    const nameOf = (id: string) => names.get(byId.get(id.toLowerCase())?.id ?? "") ?? "Client";
    const mine = (id: string) => byId.get(id.toLowerCase());
    const clientRef = (id: string): CitationRef => ({ kind: "client", id });
    const clientLabel = (r: CitationRef) => (r.kind === "client" ? nameOf(r.id) : `${r.id.slice(0, 8)}`);

    switch (name) {
      case "listClients": {
        const rows = clients.slice(0, MAX_ROWS * 3).map((c) => ({ name: names.get(c.id), client_id: c.id, status: c.status, goal: c.goal, started: c.startDate }));
        return done(rows, rows.map((r) => clientRef(r.client_id)), clientLabel);
      }
      case "getClientOverview": {
        const { client_id } = args as z.infer<typeof SCHEMAS.getClientOverview>;
        const c = mine(client_id);
        if (!c) return failed("No client with that id.");
        const o = await data.overview(c.id);
        return done({ name: nameOf(c.id), client_id: c.id, status: c.status, goal: c.goal, started: c.startDate, ...o }, [clientRef(c.id)], clientLabel);
      }
      case "getMissedCheckIns": {
        const { since_days } = args as z.infer<typeof SCHEMAS.getMissedCheckIns>;
        const visible = (await data.missedCheckIns(since_days)).filter((m) => mine(m.clientId)).slice(0, MAX_ROWS);
        const rows = visible.map((m) => ({ name: nameOf(m.clientId), client_id: m.clientId, check_in_id: m.checkInId, due: m.dueOn }));
        const refs: CitationRef[] = visible.flatMap((m): CitationRef[] => [clientRef(m.clientId), { kind: "check_in", id: m.checkInId }]);
        return done(rows, refs, (r) => (r.kind === "client" ? nameOf(r.id) : `${nameOf(visible.find((m) => m.checkInId === r.id)?.clientId ?? "")}'s missed check-in`));
      }
      case "getWeightTrend": {
        const { client_id } = args as z.infer<typeof SCHEMAS.getWeightTrend>;
        const c = mine(client_id);
        if (!c) return failed("No client with that id.");
        return done({ name: nameOf(c.id), client_id: c.id, ...(await data.weightTrend(c.id)) }, [clientRef(c.id)], clientLabel);
      }
      case "getAdherence": {
        const { client_id, days } = args as z.infer<typeof SCHEMAS.getAdherence>;
        const c = mine(client_id);
        if (!c) return failed("No client with that id.");
        return done({ name: nameOf(c.id), client_id: c.id, ...(await data.adherence(c.id, days)) }, [clientRef(c.id)], clientLabel);
      }
      case "getRiskRanking": {
        const { limit } = args as z.infer<typeof SCHEMAS.getRiskRanking>;
        const ranked = (await data.riskRanking(limit)).filter((r) => mine(r.clientId)).slice(0, limit);
        const rows = ranked.map((r, i) => ({ rank: i + 1, name: nameOf(r.clientId), client_id: r.clientId, score: r.score, level: r.level, reason: r.reason }));
        return done(rows, ranked.map((r) => clientRef(r.clientId)), clientLabel);
      }
      case "searchThemes": {
        const { theme, since_days } = args as z.infer<typeof SCHEMAS.searchThemes>;
        const hits = (await data.checkInsWithText(since_days))
          .filter((c) => mine(c.clientId))
          .map((c) => ({ ...c, matches: c.texts.filter((t) => detectThemes(t).includes(theme as Theme)) }))
          .filter((c) => c.matches.length > 0)
          .slice(0, 15);
        const rows = hits.map((h) => ({ name: nameOf(h.clientId), client_id: h.clientId, check_in_id: h.id, due: h.dueOn, quotes: h.matches.slice(0, 2).map((t) => wrapUntrusted("quote", t.slice(0, 200), nonce)) }));
        const refs: CitationRef[] = hits.flatMap((h): CitationRef[] => [clientRef(h.clientId), { kind: "check_in", id: h.id }]);
        return done(rows, refs, (r) => (r.kind === "client" ? nameOf(r.id) : `${nameOf(hits.find((h) => h.id === r.id)?.clientId ?? "")}'s check-in`));
      }
      case "getRecentCheckIns": {
        const { client_id, limit } = args as z.infer<typeof SCHEMAS.getRecentCheckIns>;
        const c = mine(client_id);
        if (!c) return failed("No client with that id.");
        const list = await data.recentCheckIns(c.id, limit);
        const rows = list.map((ci) => ({ check_in_id: ci.id, due: ci.dueOn, state: ci.state, scores: ci.scales, written: ci.texts.slice(0, 4).map((t) => wrapUntrusted("answer", t, nonce)) }));
        return done({ name: nameOf(c.id), client_id: c.id, check_ins: rows }, [clientRef(c.id), ...list.map((ci): CitationRef => ({ kind: "check_in", id: ci.id }))], (r) => (r.kind === "client" ? nameOf(r.id) : `${nameOf(c.id)}'s check-in`));
      }
    }
  }

  return {
    /** Validates the arguments against the tool's strict schema, then runs it. Anything unexpected becomes an error result the model can read. */
    async execute(name: string, input: unknown): Promise<ToolOutput> {
      // Own properties only: `in` would accept "__proto__", "constructor" and friends from the prototype chain.
      if (!Object.hasOwn(SCHEMAS, name)) return failed(`Unknown tool "${name.slice(0, 40)}". Use only the tools provided.`);
      const parsed = SCHEMAS[name as ToolName].strict().safeParse(input);
      if (!parsed.success) return failed(`Invalid arguments: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "input"} ${i.message}`).join("; ")}`);
      return run(name as ToolName, parsed.data as never);
    },
    /** Human labels for everything the tools made citable, for showing sources. */
    labels: () => labels,
  };
}
