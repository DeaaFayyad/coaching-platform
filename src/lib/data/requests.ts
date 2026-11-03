import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MEDIA_LIMITS } from "@/lib/config";
import type { Database } from "@/lib/db/types";
import { addDays, type YMD } from "@/lib/format/au";
import { REQUEST_MEDIA_BUCKET } from "@/lib/media/rules";
import { completionRate, type ClientRequest } from "@/lib/requests/rules";
import { CANT_REASONS, isRequestType, type CantReason, type RequestStatus } from "@/lib/requests/spec";
import { painAreaIn, type SuggestionFacts } from "@/lib/requests/suggest";

type Db = SupabaseClient<Database>;

type Row = Database["public"]["Tables"]["coach_requests"]["Row"];

const asStatus = (s: string): RequestStatus => (["open", "submitted", "reviewed", "needs_redo", "closed"].includes(s) ? (s as RequestStatus) : "open");

const toClientRequest = (r: Row, redoReason = ""): ClientRequest => ({
  id: r.id,
  type: isRequestType(r.type) ? r.type : "custom",
  title: r.title,
  instructions: r.instructions,
  exerciseId: r.exercise_id,
  exerciseLabel: r.exercise_label,
  exampleUrl: r.example_url,
  dueKind: (["this_session", "by_date", "no_rush"] as const).find((d) => d === r.due_kind) ?? "no_rush",
  dueOn: r.due_on,
  reminderMode: (["at_exercise", "any_workout", "end_of_workout", "today_screen", "next_check_in"] as const).find((m) => m === r.reminder_mode) ?? "today_screen",
  repeatUntilDone: r.repeat_until_done,
  repeatCap: r.repeat_cap,
  status: asStatus(r.status),
  redoReason,
});

// --- the client's side -------------------------------------------------------------------------------------------

export interface ClientRequestItem extends ClientRequest {
  createdAt: string;
  /** What the coach said when they reviewed it, if they did. */
  reviewComment: string;
  verdict: "looks_good" | "redo" | null;
}

/** A client's own requests: everything waiting, and what was sent or reviewed lately. Row-level security means it is only theirs. */
export async function listClientRequests(db: Db, clientId: string): Promise<ClientRequestItem[]> {
  const { data: rows, error } = await db.from("coach_requests").select("*").eq("client_id", clientId).neq("status", "closed").order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  if (rows.length === 0) return [];
  const { data: subs, error: subError } = await db.from("request_submissions").select("request_id, verdict, review_comment, reviewed_at, created_at").in("request_id", rows.map((r) => r.id)).eq("status", "uploaded").order("created_at", { ascending: false }).limit(400);
  if (subError) throw subError;
  const latest = new Map<string, (typeof subs)[number]>();
  for (const s of subs) if (!latest.has(s.request_id)) latest.set(s.request_id, s);
  return rows.map((r) => {
    const sub = latest.get(r.id);
    const verdict = sub?.verdict === "looks_good" || sub?.verdict === "redo" ? sub.verdict : null;
    return { ...toClientRequest(r, r.status === "needs_redo" ? (sub?.review_comment ?? "") : ""), createdAt: r.created_at, reviewComment: sub?.review_comment ?? "", verdict };
  });
}

export interface SubmissionView {
  id: string;
  kind: "video" | "photo" | "text" | "number";
  body: string;
  value: number | null;
  unit: "kg" | "cm" | null;
  durationSeconds: number | null;
  createdAt: string;
  /** "pending" only ever shows to the client, whose upload is still on its way. */
  status: "pending" | "uploaded";
  verdict: "looks_good" | "redo" | null;
  reviewComment: string;
  reviewedAt: string | null;
  thumbUrl: string | null;
  url: string | null;
  /** The coach's notes at moments of a video, in order. */
  notes: { id: string; at: number; body: string }[];
}

async function submissionsFor(db: Db, requestId: string): Promise<SubmissionView[]> {
  const { data: rows, error } = await db.from("request_submissions").select("id, kind, body, value, unit, duration_seconds, created_at, status, verdict, review_comment, reviewed_at, storage_path, thumb_path").eq("request_id", requestId).order("created_at", { ascending: false }).limit(30);
  if (error) throw error;
  const paths = rows.flatMap((r) => [r.storage_path, r.thumb_path]).filter((p): p is string => !!p);
  const noteRows = rows.length > 0 ? await db.from("request_submission_notes").select("id, submission_id, at_seconds, body").in("submission_id", rows.map((r) => r.id)).order("at_seconds").limit(300) : { data: [], error: null };
  if (noteRows.error) throw noteRows.error;
  const urlOf = new Map<string, string>();
  if (paths.length > 0) {
    const { data: signed } = await db.storage.from(REQUEST_MEDIA_BUCKET).createSignedUrls(paths, MEDIA_LIMITS.signedUrlSeconds);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urlOf.set(s.path, s.signedUrl);
  }
  return rows.map((r) => ({
    id: r.id,
    kind: (["video", "photo", "text", "number"] as const).find((k) => k === r.kind) ?? "text",
    body: r.body,
    value: r.value === null ? null : Number(r.value),
    unit: r.unit === "kg" || r.unit === "cm" ? r.unit : null,
    durationSeconds: r.duration_seconds === null ? null : Number(r.duration_seconds),
    createdAt: r.created_at,
    status: r.status === "pending" ? "pending" : "uploaded",
    verdict: r.verdict === "looks_good" || r.verdict === "redo" ? r.verdict : null,
    reviewComment: r.review_comment,
    reviewedAt: r.reviewed_at,
    thumbUrl: (r.thumb_path ? urlOf.get(r.thumb_path) : undefined) ?? (r.kind === "photo" && r.storage_path ? urlOf.get(r.storage_path) : undefined) ?? null,
    url: r.storage_path ? (urlOf.get(r.storage_path) ?? null) : null,
    notes: noteRows.data!.filter((n) => n.submission_id === r.id).map((n) => ({ id: n.id, at: Number(n.at_seconds), body: n.body })),
  }));
}

/** One request for the client's answer screen, with what they have already sent. */
export async function getClientRequest(db: Db, requestId: string, clientId: string): Promise<{ request: ClientRequestItem; submissions: SubmissionView[] } | null> {
  const { data: row, error } = await db.from("coach_requests").select("*").eq("id", requestId).eq("client_id", clientId).maybeSingle();
  if (error) throw error;
  if (!row) return null;
  const submissions = await submissionsFor(db, requestId);
  const redo = submissions.find((s) => s.verdict === "redo");
  const latestVerdict = submissions.find((s) => s.verdict !== null);
  return { request: { ...toClientRequest(row, row.status === "needs_redo" ? (redo?.reviewComment ?? "") : ""), createdAt: row.created_at, reviewComment: latestVerdict?.reviewComment ?? "", verdict: latestVerdict?.verdict ?? null }, submissions };
}

/** How many times each request has been brought up in one workout (to keep to the cap even after a refresh). */
export async function shownInSession(db: Db, sessionId: string): Promise<Record<string, number>> {
  const { data, error } = await db.from("request_events").select("request_id").eq("session_id", sessionId).eq("kind", "shown").limit(500);
  if (error) throw error;
  const out: Record<string, number> = {};
  for (const e of data) out[e.request_id] = (out[e.request_id] ?? 0) + 1;
  return out;
}

// --- the coach's side --------------------------------------------------------------------------------------------

export interface CoachRequestItem {
  id: string;
  clientId: string;
  clientName: string;
  type: string;
  title: string;
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
  dueKind: string;
  dueOn: string | null;
  exerciseLabel: string;
  /** When the latest answer arrived (null if none yet). */
  submittedAt: string | null;
  /** How many times the client said they can't, and the latest reason (fixed chips, no free text). */
  cantCount: number;
  lastReason: CantReason | null;
}

/** Requests this coach sent (all of them, or one client's), newest activity first. Read as the coach. */
export async function listCoachRequests(db: Db, opts: { clientId?: string; limit?: number } = {}): Promise<CoachRequestItem[]> {
  let q = db.from("coach_requests").select("*").order("updated_at", { ascending: false }).limit(opts.limit ?? 200);
  if (opts.clientId) q = q.eq("client_id", opts.clientId);
  const { data: rows, error } = await q;
  if (error) throw error;
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [clients, subs, events] = await Promise.all([
    db.from("clients").select("id, full_name").in("id", [...new Set(rows.map((r) => r.client_id))]),
    db.from("request_submissions").select("request_id, created_at").in("request_id", ids).eq("status", "uploaded").order("created_at", { ascending: false }).limit(1000),
    db.from("request_events").select("request_id, reason, created_at").in("request_id", ids).eq("kind", "cant").order("created_at", { ascending: false }).limit(1000),
  ]);
  if (clients.error) throw clients.error;
  if (subs.error) throw subs.error;
  if (events.error) throw events.error;
  const nameOf = new Map(clients.data.map((c) => [c.id, c.full_name]));
  const lastSub = new Map<string, string>();
  for (const s of subs.data) if (!lastSub.has(s.request_id)) lastSub.set(s.request_id, s.created_at);
  const cant = new Map<string, { n: number; reason: CantReason | null }>();
  for (const e of events.data) {
    const cur = cant.get(e.request_id) ?? { n: 0, reason: null };
    cant.set(e.request_id, { n: cur.n + 1, reason: cur.reason ?? (CANT_REASONS.find((r) => r.key === e.reason)?.key ?? null) });
  }
  return rows.map((r) => ({
    id: r.id,
    clientId: r.client_id,
    clientName: nameOf.get(r.client_id) ?? "Client",
    type: r.type,
    title: r.title,
    status: asStatus(r.status),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    dueKind: r.due_kind,
    dueOn: r.due_on,
    exerciseLabel: r.exercise_label,
    submittedAt: lastSub.get(r.id) ?? null,
    cantCount: cant.get(r.id)?.n ?? 0,
    lastReason: cant.get(r.id)?.reason ?? null,
  }));
}

export interface ReviewData {
  request: ClientRequestItem & { clientId: string; clientName: string; origin: string; sessionId: string | null; createdAt: string };
  submissions: SubmissionView[];
  /** Counts of what the client did with reminders (never words): shown, passed, later, can't (with the reasons given). */
  activity: { shown: number; passed: number; later: number; cant: number; reasons: { reason: CantReason; count: number }[] };
}

/** One request with its answers (signed links, made as the coach) for the review screen. Pending uploads never appear. */
export async function getRequestReview(db: Db, requestId: string): Promise<ReviewData | null> {
  const { data: row, error } = await db.from("coach_requests").select("*").eq("id", requestId).maybeSingle();
  if (error) throw error;
  if (!row) return null;
  const [client, submissions, events] = await Promise.all([
    db.from("clients").select("full_name").eq("id", row.client_id).maybeSingle(),
    submissionsFor(db, requestId),
    db.from("request_events").select("kind, reason").eq("request_id", requestId).limit(1000),
  ]);
  if (events.error) throw events.error;
  const count = (k: string) => events.data.filter((e) => e.kind === k).length;
  const reasons = CANT_REASONS.map((r) => ({ reason: r.key, count: events.data.filter((e) => e.kind === "cant" && e.reason === r.key).length })).filter((r) => r.count > 0);
  const redo = submissions.find((s) => s.verdict === "redo");
  return {
    request: { ...toClientRequest(row, redo?.reviewComment ?? ""), createdAt: row.created_at, reviewComment: submissions.find((s) => s.verdict)?.reviewComment ?? "", verdict: submissions.find((s) => s.verdict)?.verdict ?? null, clientId: row.client_id, clientName: client.data?.full_name ?? "Client", origin: row.origin, sessionId: row.session_id },
    submissions: submissions.filter((s) => s.status === "uploaded"),
    activity: { shown: count("shown"), passed: count("passed"), later: count("later"), cant: count("cant"), reasons },
  };
}

export interface TemplateItem {
  id: string;
  name: string;
  type: string;
  title: string;
  instructions: string;
  exerciseLabel: string;
  exampleUrl: string | null;
  dueKind: string;
  reminderMode: string;
  repeatUntilDone: boolean;
  repeatCap: number;
}

export async function listRequestTemplates(db: Db): Promise<TemplateItem[]> {
  const { data, error } = await db.from("request_templates").select("*").order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  return data.map((t) => ({ id: t.id, name: t.name, type: t.type, title: t.title, instructions: t.instructions, exerciseLabel: t.exercise_label, exampleUrl: t.example_url, dueKind: t.due_kind, reminderMode: t.reminder_mode, repeatUntilDone: t.repeat_until_done, repeatCap: t.repeat_cap }));
}

/** How many answers are waiting for this coach to review (for the nav badge and the Today list). */
export async function countToReview(db: Db): Promise<number> {
  const { count, error } = await db.from("coach_requests").select("id", { count: "exact", head: true }).eq("status", "submitted");
  if (error) throw error;
  return count ?? 0;
}

/** The facts the suggestion rules look at, for one client. Never a photo, a video or an answer. */
export async function suggestionFacts(db: Db, clientId: string, joinedAt: string, today: YMD): Promise<SuggestionFacts> {
  const since = `${addDays(today, -14)}T00:00:00Z`;
  const [program, messages, decided, open] = await Promise.all([
    db.from("programs").select("id").eq("client_id", clientId).eq("status", "active").maybeSingle(),
    // What they said to their coach in the last two weeks (a coach may read their own client's messages). Never a private note.
    db.from("messages").select("body").eq("client_id", clientId).eq("sender_role", "client").gte("created_at", since).order("created_at", { ascending: false }).limit(60),
    db.from("request_suggestions").select("key").eq("client_id", clientId),
    db.from("coach_requests").select("type, exercise_id").eq("client_id", clientId).in("status", ["open", "needs_redo", "submitted"]),
  ]);
  if (program.error) throw program.error;
  if (messages.error) throw messages.error;
  if (decided.error) throw decided.error;
  if (open.error) throw open.error;

  let lifts: { id: string; name: string }[] = [];
  if (program.data) {
    const { data: pe } = await db.from("program_exercises").select("exercise_id").eq("program_id", program.data.id).limit(200);
    const ids = [...new Set((pe ?? []).map((p) => p.exercise_id))];
    if (ids.length > 0) {
      const { data: ex } = await db.from("exercises").select("id, name").in("id", ids);
      lifts = (ex ?? []).map((e) => ({ id: e.id, name: e.name }));
    }
  }
  const weeks = Math.max(0, Math.floor((new Date(`${today}T00:00:00Z`).getTime() - new Date(joinedAt).getTime()) / (7 * 86_400_000)));
  return {
    weeksSinceJoined: weeks,
    programLifts: lifts,
    painArea: painAreaIn(messages.data.map((m) => m.body)),
    decided: decided.data.map((d) => d.key),
    openRequests: open.data.map((o) => ({ type: isRequestType(o.type) ? o.type : "custom", exerciseId: o.exercise_id })),
  };
}

// --- the Engagement page -----------------------------------------------------------------------------------------

export interface RequestStats {
  sent: number;
  answered: number;
  rate: number | null;
  /** The reasons clients gave for "I can't", counted (fixed chips only). */
  reasons: { reason: CantReason; count: number }[];
}

/** Requests sent in the last `days` days and how many were answered: the share is the "completion rate". */
export async function getRequestStats(db: Db, today: YMD, days = 30): Promise<RequestStats> {
  const from = `${addDays(today, -days)}T00:00:00Z`;
  const { data: rows, error } = await db.from("coach_requests").select("id, status").gte("created_at", from).limit(2000);
  if (error) throw error;
  if (rows.length === 0) return { sent: 0, answered: 0, rate: null, reasons: [] };
  const ids = rows.map((r) => r.id);
  const [subs, events] = await Promise.all([
    db.from("request_submissions").select("request_id").in("request_id", ids).eq("status", "uploaded").limit(5000),
    db.from("request_events").select("reason").in("request_id", ids).eq("kind", "cant").limit(5000),
  ]);
  if (subs.error) throw subs.error;
  if (events.error) throw events.error;
  const answeredIds = new Set(subs.data.map((s) => s.request_id));
  const rate = completionRate(rows.map((r) => ({ status: asStatus(r.status), answered: answeredIds.has(r.id) })));
  const reasons = CANT_REASONS.map((r) => ({ reason: r.key, count: events.data.filter((e) => e.reason === r.key).length })).filter((r) => r.count > 0);
  return { ...rate, reasons };
}
