import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_FORM_NAME, DEFAULT_QUESTIONS } from "@/lib/checkins/defaults";
import { buildTrends, type QuestionTrend } from "@/lib/checkins/trends";
import { questionsFromSnapshot } from "@/lib/checkins/validate";
import type { Question } from "@/lib/checkins/types";
import { toJson } from "@/lib/db/json";
import type { Database, Enums, Tables } from "@/lib/db/types";
import { addDays, type YMD } from "@/lib/format/au";
import type { SafetyCategory } from "@/lib/safety/screen";
import { PHOTO_BUCKET } from "./progress-constants";

type Db = SupabaseClient<Database>;

const SIGNED_URL_SECONDS = 300;
export const INBOX_WINDOW_DAYS = 120;

export type InboxFilter = "new" | "follow_up" | "reviewed" | "missed" | "all";
export const INBOX_FILTERS: { key: InboxFilter; label: string }[] = [
  { key: "new", label: "New" },
  { key: "follow_up", label: "Follow up" },
  { key: "reviewed", label: "Reviewed" },
  { key: "missed", label: "Missed" },
  { key: "all", label: "All" },
];

export interface InboxItem {
  id: string;
  clientId: string;
  clientName: string;
  dueOn: YMD;
  state: Enums<"check_in_state">;
  reviewStatus: Enums<"review_status"> | null;
  submittedAt: string | null;
  /** Open safety flags raised from this check-in (most serious first). */
  flags: SafetyCategory[];
}

const SEVERITY: SafetyCategory[] = ["self_harm", "disordered_eating", "other", "injury"];
const bySeverity = (a: SafetyCategory, b: SafetyCategory) => SEVERITY.indexOf(a) - SEVERITY.indexOf(b);

export async function listInbox(db: Db, filter: InboxFilter, today: YMD, clientId?: string): Promise<InboxItem[]> {
  let q = db
    .from("check_ins")
    .select("id, client_id, due_on, state, review_status, submitted_at, clients(full_name)")
    .in("state", ["submitted", "missed"])
    .gte("due_on", addDays(today, -INBOX_WINDOW_DAYS))
    .order("due_on", { ascending: false })
    .order("submitted_at", { ascending: false, nullsFirst: false })
    .limit(300);
  if (clientId) q = q.eq("client_id", clientId);
  if (filter === "new") q = q.eq("state", "submitted").eq("review_status", "new");
  else if (filter === "follow_up") q = q.eq("review_status", "needs_follow_up");
  else if (filter === "reviewed") q = q.eq("review_status", "reviewed");
  else if (filter === "missed") q = q.eq("state", "missed");
  const { data, error } = await q;
  if (error) throw error;

  const flags = await openFlagsFor(db, "check_in", data.map((r) => r.id));
  const items = data.map((r) => ({
    id: r.id,
    clientId: r.client_id,
    clientName: r.clients?.full_name ?? "Client",
    dueOn: r.due_on,
    state: r.state,
    reviewStatus: r.review_status,
    submittedAt: r.submitted_at,
    flags: (flags.get(r.id) ?? []).sort(bySeverity),
  }));
  // Anything a person needs to look at personally floats to the top; otherwise newest first (as queried).
  return items.sort((a, b) => Number(b.flags.length > 0) - Number(a.flags.length > 0));
}

async function openFlagsFor(db: Db, sourceType: "check_in" | "message", ids: string[]): Promise<Map<string, SafetyCategory[]>> {
  const out = new Map<string, SafetyCategory[]>();
  if (ids.length === 0) return out;
  const { data, error } = await db.from("attention_flags").select("source_id, category").eq("source_type", sourceType).eq("status", "open").in("source_id", ids);
  if (error) throw error;
  for (const f of data) out.set(f.source_id, [...(out.get(f.source_id) ?? []), f.category as SafetyCategory]);
  return out;
}

export interface InboxCounts {
  new: number;
  followUp: number;
  missed: number;
}

export async function inboxCounts(db: Db, today: YMD): Promise<InboxCounts> {
  const { data, error } = await db
    .from("check_ins")
    .select("state, review_status")
    .in("state", ["submitted", "missed"])
    .gte("due_on", addDays(today, -INBOX_WINDOW_DAYS))
    .limit(2000);
  if (error) throw error;
  return {
    new: data.filter((r) => r.state === "submitted" && r.review_status === "new").length,
    followUp: data.filter((r) => r.review_status === "needs_follow_up").length,
    missed: data.filter((r) => r.state === "missed").length,
  };
}

export interface AnswerView {
  questionId: string;
  label: string;
  type: Question["type"];
  valueNumber: number | null;
  valueText: string | null;
  valueBool: boolean | null;
  photoUrl: string | null;
  /** True when a photo was attached (even if no signed URL was made for it). */
  hasPhoto: boolean;
  unit: string | null;
  linkedMetric: string | null;
  min: number;
  max: number;
}

export interface FlagView {
  id: string;
  category: SafetyCategory;
  via: "text" | "request" | "ai";
  matched: string | null;
  /** For an AI-detected flag: why, and the client's own words it quoted. Empty on older flags until the brief is run again. */
  aiReason: string | null;
  aiExcerpt: string | null;
  status: "open" | "resolved";
  createdAt: string;
}

export interface CheckInDetail {
  id: string;
  clientId: string;
  clientName: string;
  dueOn: YMD;
  state: Enums<"check_in_state">;
  reviewStatus: Enums<"review_status"> | null;
  submittedAt: string | null;
  coachNotes: string;
  formName: string;
  answers: AnswerView[];
  trends: QuestionTrend[];
  flags: FlagView[];
}

export async function getCheckInDetail(db: Db, id: string, opts: { withPhotos?: boolean } = {}): Promise<CheckInDetail | null> {
  const withPhotos = opts.withPhotos ?? true;
  const { data: ci, error } = await db.from("check_ins").select("*, clients(full_name)").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!ci) return null;

  const [answers, history, flags, note] = await Promise.all([
    db.from("check_in_answers").select("*").eq("check_in_id", id).limit(100),
    db
      .from("check_ins")
      .select("id, due_on, check_in_answers(question_id, question_label, question_type, value_number)")
      .eq("client_id", ci.client_id)
      .eq("state", "submitted")
      .lte("due_on", ci.due_on)
      .order("due_on", { ascending: false })
      .limit(8),
    db.from("attention_flags").select("id, category, matched, status, created_at, via, ai_reason, ai_excerpt").eq("source_type", "check_in").eq("source_id", id).limit(10),
    // The coach's private notes live in their own coach-only table (a client can read the check-in row, not this).
    db.from("check_in_notes").select("notes").eq("check_in_id", id).maybeSingle(),
  ]);
  if (note.error) throw note.error;
  if (answers.error) throw answers.error;
  if (history.error) throw history.error;
  if (flags.error) throw flags.error;

  // Photos live in a private bucket: sign with the caller's own session so storage RLS decides.
  const photoIds = answers.data.map((a) => a.photo_id).filter((p): p is string => !!p);
  const photoUrls = new Map<string, string>();
  if (withPhotos && photoIds.length > 0) {
    const { data: photos } = await db.from("progress_photos").select("id, storage_path").in("id", photoIds);
    const { data: signed } = await db.storage.from(PHOTO_BUCKET).createSignedUrls((photos ?? []).map((p) => p.storage_path), SIGNED_URL_SECONDS);
    (photos ?? []).forEach((p, i) => {
      const url = signed?.[i]?.signedUrl;
      if (url) photoUrls.set(p.id, url);
    });
  }

  const questions = questionsFromSnapshot(ci.form_snapshot);
  const byId = new Map(answers.data.map((a) => [a.question_id, a]));
  const views: AnswerView[] = [];
  for (const q of questions) {
    const a = byId.get(q.id);
    if (!a) continue;
    views.push({
      questionId: q.id,
      label: q.label,
      type: q.type,
      valueNumber: a.value_number === null ? null : Number(a.value_number),
      valueText: a.value_text,
      valueBool: a.value_bool,
      photoUrl: a.photo_id ? (photoUrls.get(a.photo_id) ?? null) : null,
      hasPhoto: a.photo_id !== null,
      unit: q.config.unit ?? null,
      linkedMetric: q.config.linked_metric ?? null,
      min: q.config.min ?? 1,
      max: q.config.max ?? 10,
    });
  }

  const trends = buildTrends(
    history.data.map((h) => ({
      dueOn: h.due_on,
      answers: h.check_in_answers.map((a) => ({ questionId: a.question_id, label: a.question_label, type: a.question_type, valueNumber: a.value_number === null ? null : Number(a.value_number) })),
    })),
  );

  return {
    id: ci.id,
    clientId: ci.client_id,
    clientName: (ci as { clients?: { full_name: string } | null }).clients?.full_name ?? "Client",
    dueOn: ci.due_on,
    state: ci.state,
    reviewStatus: ci.review_status,
    submittedAt: ci.submitted_at,
    coachNotes: note.data?.notes ?? "",
    formName: (ci.form_snapshot as { name?: string } | null)?.name ?? "Check-in",
    answers: views,
    trends,
    flags: flags.data.map((f) => ({ id: f.id, category: f.category as SafetyCategory, via: f.via as FlagView["via"], matched: f.matched, aiReason: f.ai_reason, aiExcerpt: f.ai_excerpt, status: f.status as "open" | "resolved", createdAt: f.created_at })).sort((a, b) => bySeverity(a.category, b.category)),
  };
}

// --- the client's side -------------------------------------------------------------------------------------
export interface PendingCheckIn {
  id: string;
  dueOn: YMD;
  formName: string;
  questions: Question[];
}

/** The check-in the client should fill in now: pending and due today or earlier (the latest one). */
export async function getPendingCheckIn(db: Db, clientId: string, today: YMD): Promise<PendingCheckIn | null> {
  const { data, error } = await db
    .from("check_ins")
    .select("id, due_on, form_snapshot")
    .eq("client_id", clientId)
    .eq("state", "pending")
    .lte("due_on", today)
    .order("due_on", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { id: data.id, dueOn: data.due_on, formName: (data.form_snapshot as { name?: string } | null)?.name ?? "Check-in", questions: questionsFromSnapshot(data.form_snapshot) };
}

export interface CheckInHistoryItem {
  id: string;
  dueOn: YMD;
  state: Enums<"check_in_state">;
  reviewStatus: Enums<"review_status"> | null;
  submittedAt: string | null;
}

export async function listClientCheckIns(db: Db, clientId: string, limit = 30): Promise<CheckInHistoryItem[]> {
  const { data, error } = await db.from("check_ins").select("id, due_on, state, review_status, submitted_at").eq("client_id", clientId).order("due_on", { ascending: false }).limit(limit);
  if (error) throw error;
  return data.map((r) => ({ id: r.id, dueOn: r.due_on, state: r.state, reviewStatus: r.review_status, submittedAt: r.submitted_at }));
}

// --- forms and schedules (coach) ------------------------------------------------------------------------------
export type FormRow = Tables<"check_in_forms">;

export async function listForms(db: Db): Promise<(FormRow & { questionCount: number })[]> {
  const { data, error } = await db.from("check_in_forms").select("*").is("archived_at", null).order("name").limit(100);
  if (error) throw error;
  return data.map((f) => ({ ...f, questionCount: Array.isArray(f.questions) ? f.questions.length : 0 }));
}

export async function getForm(db: Db, id: string): Promise<(FormRow & { parsed: Question[] }) | null> {
  const { data, error } = await db.from("check_in_forms").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? { ...data, parsed: questionsFromSnapshot({ questions: data.questions }) } : null;
}

export async function getSchedule(db: Db, clientId: string): Promise<Tables<"check_in_schedules"> | null> {
  const { data, error } = await db.from("check_in_schedules").select("*").eq("client_id", clientId).maybeSingle();
  if (error) throw error;
  return data;
}

/** The coach's default form, created on first use so scheduling never needs setup. Returns its id. */
export async function ensureDefaultForm(db: Db, coachId: string): Promise<string> {
  const { data: existing, error } = await db.from("check_in_forms").select("id").eq("is_default", true).is("archived_at", null).maybeSingle();
  if (error) throw error;
  if (existing) return existing.id;
  const { data, error: insertError } = await db
    .from("check_in_forms")
    .insert({ coach_id: coachId, name: DEFAULT_FORM_NAME, questions: toJson(DEFAULT_QUESTIONS), is_default: true })
    .select("id")
    .single();
  if (insertError?.code === "23505") {
    // Another request created it a moment ago.
    const { data: again } = await db.from("check_in_forms").select("id").eq("is_default", true).is("archived_at", null).single();
    if (again) return again.id;
  }
  if (insertError) throw insertError;
  return data.id;
}
