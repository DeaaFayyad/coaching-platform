import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_FORM_NAME, DEFAULT_QUESTIONS } from "@/lib/checkins/defaults";
import { dueDatesToCreate, isOverdue, needsReminder } from "@/lib/checkins/schedule";
import { explainRisk } from "@/lib/ai/features/risk";
import { aiAvailability, createRuntime, getAiSettings } from "@/lib/ai/runtime";
import { refreshMilestones } from "@/lib/data/hub";
import { generateRecapIfDue } from "@/lib/data/recaps";
import { parseSignals, scoreMany } from "@/lib/data/risk";
import { createDigestDrafts } from "@/lib/digests/draft";
import { digestWeekFor } from "@/lib/digests/types";
import { toJson } from "@/lib/db/json";
import type { Database } from "@/lib/db/types";
import { appName, appUrl } from "@/lib/env";
import { localDate, todayIn, weekdayMon0 } from "@/lib/format/au";
import { log } from "@/lib/logger";
import { notify } from "@/lib/notifications/content";
import { getEmailProvider } from "@/lib/notifications/email";
import { createNotification } from "@/lib/notifications/service";
import { logoPublicUrl } from "@/lib/brand/logo";
import { digestEmail, type DigestLine, type EmailBrand } from "@/lib/notifications/templates";
import { screenAndFlag } from "@/lib/safety/raise";
import { createAdminClient } from "@/lib/supabase/admin";
import { videoMaintenance } from "@/lib/video/store";

type Db = SupabaseClient<Database>;

/** Counts only. This is what the job log and the cron response contain, never anything a client wrote. */
export interface DailyJobStats {
  checkInsCreated: number;
  remindersSent: number;
  markedMissed: number;
  risksScored: number;
  riskReasons: number;
  digestsDrafted: number;
  milestonesAwarded: number;
  recapsDrafted: number;
  sweepSources: number;
  digestsSent: number;
  digestsSkipped: number;
  videosSynced: number;
  videoNotices: number;
  videosExpired: number;
  videoDeletionsFailed: number;
  failedSteps: string[];
}

const SWEEP_HOURS = 48;
const DIGEST_WINDOW_HOURS = 36;
const DEFAULT_TZ = "Australia/Sydney";

interface CoachInfo {
  id: string;
  timeZone: string;
  email: string;
  firstName: string;
}

/**
 * The once-a-day job (DECISIONS.md D-080): generate due check-ins, remind, mark overdue ones missed, refresh every
 * client's risk score, re-run the safety screen over recent client text, and send one email summary per person.
 * Every step is independent and idempotent, so a failure in one never blocks the others and re-running is safe.
 */
export async function runDailyJob(now: Date = new Date()): Promise<DailyJobStats> {
  const admin = createAdminClient();
  const stats: DailyJobStats = { checkInsCreated: 0, remindersSent: 0, markedMissed: 0, risksScored: 0, riskReasons: 0, digestsDrafted: 0, milestonesAwarded: 0, recapsDrafted: 0, sweepSources: 0, digestsSent: 0, digestsSkipped: 0, videosSynced: 0, videoNotices: 0, videosExpired: 0, videoDeletionsFailed: 0, failedSteps: [] };
  const run = await admin.from("job_runs").insert({ job: "daily" }).select("id").single();

  const coaches = await loadCoaches(admin);
  const steps: [string, () => Promise<void>][] = [
    ["generate", async () => { stats.checkInsCreated = await generateCheckIns(admin, coaches, now); }],
    ["remind_and_miss", async () => { Object.assign(stats, await remindAndMiss(admin, coaches, now)); }],
    ["risk", async () => { stats.risksScored = await refreshRisk(admin, coaches, now); }],
    ["ai_risk", async () => { stats.riskReasons = await explainRisks(admin, coaches, now); }],
    ["weekly_digests", async () => { stats.digestsDrafted = await draftWeeklyDigests(admin, coaches, now); }],
    ["milestones", async () => { stats.milestonesAwarded = await awardAllMilestones(admin, coaches, now); }],
    ["recaps", async () => { stats.recapsDrafted = await draftRecaps(admin, coaches, now); }],
    ["sweep", async () => { stats.sweepSources = await safetySweep(admin, now); }],
    ["videos", async () => { Object.assign(stats, await videoMaintenance(now)); }],
    ["emails", async () => { Object.assign(stats, await sendDigests(admin, now)); }],
  ];
  for (const [name, step] of steps) {
    try {
      await step();
    } catch (e) {
      stats.failedSteps.push(name);
      log.error("job.daily.step_failed", { step: name, code: (e as { code?: string })?.code ?? "unknown" });
    }
  }

  if (!run.error) {
    await admin
      .from("job_runs")
      .update({ finished_at: new Date().toISOString(), status: stats.failedSteps.length === 0 ? "ok" : stats.failedSteps.length === steps.length ? "failed" : "partial", stats: toJson(stats) })
      .eq("id", run.data.id);
  }
  log.info("job.daily.done", { created: stats.checkInsCreated, reminders: stats.remindersSent, missed: stats.markedMissed, scored: stats.risksScored, failed: stats.failedSteps.join(",") });
  return stats;
}

async function loadCoaches(admin: Db): Promise<Map<string, CoachInfo>> {
  const { data, error } = await admin.from("profiles").select("id, timezone, email, full_name").eq("role", "coach").limit(5000);
  if (error) throw error;
  return new Map(data.map((p) => [p.id, { id: p.id, timeZone: p.timezone || DEFAULT_TZ, email: p.email, firstName: p.full_name.split(/\s+/)[0] || "there" }]));
}

// --- 1. create the check-ins that are due ----------------------------------------------------------------------
async function generateCheckIns(admin: Db, coaches: Map<string, CoachInfo>, now: Date): Promise<number> {
  const { data: schedules, error } = await admin
    .from("check_in_schedules")
    .select("id, client_id, form_id, weekday, created_at, clients!inner(id, coach_id, status, profile_id)")
    .eq("active", true)
    .eq("clients.status", "active")
    .not("clients.profile_id", "is", null) // someone who hasn't joined can't answer, so they'd only ever be "missed"
    .limit(10000);
  if (error) throw error;
  if (schedules.length === 0) return 0;

  const formIds = [...new Set(schedules.map((s) => s.form_id).filter((f): f is string => !!f))];
  const { data: forms, error: formError } = formIds.length > 0 ? await admin.from("check_in_forms").select("id, name, questions").in("id", formIds) : { data: [], error: null };
  if (formError) throw formError;
  const formById = new Map(forms.map((f) => [f.id, f]));
  const fallback = { name: DEFAULT_FORM_NAME, questions: toJson(DEFAULT_QUESTIONS) };

  const rows = schedules.flatMap((s) => {
    const coach = coaches.get(s.clients.coach_id);
    const tz = coach?.timeZone ?? DEFAULT_TZ;
    const form = (s.form_id && formById.get(s.form_id)) || null;
    return dueDatesToCreate(s.weekday, todayIn(tz, now), localDate(s.created_at, tz)).map((dueOn) => ({
      client_id: s.client_id,
      coach_id: s.clients.coach_id,
      form_id: form?.id ?? null,
      schedule_id: s.id,
      due_on: dueOn,
      form_snapshot: toJson({ name: form?.name ?? fallback.name, questions: form?.questions ?? fallback.questions }),
    }));
  });
  if (rows.length === 0) return 0;

  // ignoreDuplicates: a check-in that already exists for that client and day is left alone, and only new rows come back.
  const { data: created, error: insertError } = await admin.from("check_ins").upsert(rows, { onConflict: "client_id,due_on", ignoreDuplicates: true }).select("id, client_id");
  if (insertError) throw insertError;

  const profileOf = new Map(schedules.map((s) => [s.client_id, s.clients.profile_id]));
  for (const c of created) {
    const profileId = profileOf.get(c.client_id);
    if (profileId) await createNotification(profileId, notify.checkInDue(), { check_in_id: c.id });
  }
  return created.length;
}

// --- 2. remind the day after, mark overdue ones missed ---------------------------------------------------------
async function remindAndMiss(admin: Db, coaches: Map<string, CoachInfo>, now: Date): Promise<Pick<DailyJobStats, "remindersSent" | "markedMissed">> {
  const { data: pending, error } = await admin.from("check_ins").select("id, coach_id, due_on, clients!inner(full_name, profile_id)").eq("state", "pending").limit(10000);
  if (error) throw error;

  const remind: typeof pending = [];
  const miss: typeof pending = [];
  for (const ci of pending) {
    const today = todayIn(coaches.get(ci.coach_id)?.timeZone ?? DEFAULT_TZ, now);
    if (isOverdue(ci.due_on, today)) miss.push(ci);
    else if (needsReminder(ci.due_on, today)) remind.push(ci);
  }

  let remindersSent = 0;
  if (remind.length > 0) {
    const { data: already } = await admin.from("notifications").select("data").eq("type", "check_in_reminder").in("data->>check_in_id", remind.map((r) => r.id)).limit(10000);
    const done = new Set((already ?? []).map((n) => (n.data as { check_in_id?: string }).check_in_id));
    for (const ci of remind) {
      if (done.has(ci.id) || !ci.clients.profile_id) continue;
      if (await createNotification(ci.clients.profile_id, notify.checkInReminder(), { check_in_id: ci.id })) remindersSent += 1;
    }
  }

  let markedMissed = 0;
  if (miss.length > 0) {
    const { data: changed, error: updateError } = await admin.from("check_ins").update({ state: "missed" }).in("id", miss.map((m) => m.id)).eq("state", "pending").select("id");
    if (updateError) throw updateError;
    markedMissed = changed.length;
    const changedIds = new Set(changed.map((c) => c.id));
    for (const ci of miss) if (changedIds.has(ci.id)) await createNotification(ci.coach_id, notify.checkInMissed(ci.clients.full_name), { check_in_id: ci.id });
  }
  return { remindersSent, markedMissed };
}

// --- 3. risk scores -----------------------------------------------------------------------------------------------
async function refreshRisk(admin: Db, coaches: Map<string, CoachInfo>, now: Date): Promise<number> {
  const { data: clients, error } = await admin.from("clients").select("id, coach_id, start_date, goal_type").eq("status", "active").not("profile_id", "is", null).limit(10000);
  if (error) throw error;
  // "Today" depends on the coach's timezone, so clients are scored in groups that share one. Within a group the work is
  // batched (a handful of requests per ten clients), not done client by client.
  const byZone = new Map<string, { coachId: string; client: (typeof clients)[number] }[]>();
  for (const c of clients) {
    const tz = coaches.get(c.coach_id)?.timeZone ?? DEFAULT_TZ;
    byZone.set(tz, [...(byZone.get(tz) ?? []), { coachId: c.coach_id, client: c }]);
  }
  let scored = 0;
  for (const [tz, items] of byZone) scored += (await scoreMany(admin, items, todayIn(tz, now), tz, { serviceRole: true })).length;
  return scored;
}

// --- 3a. milestones for everyone, so the coach's "to celebrate" list is right even for clients who never open their page ----
async function awardAllMilestones(admin: Db, coaches: Map<string, CoachInfo>, now: Date): Promise<number> {
  const { data: clients, error } = await admin.from("clients").select("id, coach_id, start_date").eq("status", "active").not("profile_id", "is", null).limit(10000);
  if (error) throw error;
  let awarded = 0;
  for (let i = 0; i < clients.length; i += 3) {
    const results = await Promise.allSettled(
      clients.slice(i, i + 3).map((c) => refreshMilestones(admin, { clientId: c.id, startDate: c.start_date, today: todayIn(coaches.get(c.coach_id)?.timeZone ?? DEFAULT_TZ, now) })),
    );
    for (const r of results) {
      if (r.status === "fulfilled") awarded += r.value;
      else log.error("job.daily.milestones_failed", { code: (r.reason as { code?: string })?.code ?? "unknown" });
    }
  }
  return awarded;
}

// --- 3a'. recaps: a draft at day 30, 60, 90 and then every month, for the coach to release -----------------------------------
async function draftRecaps(admin: Db, coaches: Map<string, CoachInfo>, now: Date): Promise<number> {
  const { data: clients, error } = await admin.from("clients").select("id, coach_id, start_date").eq("status", "active").not("profile_id", "is", null).limit(10000);
  if (error) throw error;
  let drafted = 0;
  for (let i = 0; i < clients.length; i += 3) {
    const results = await Promise.allSettled(
      clients.slice(i, i + 3).map((c) => {
        const coach = coaches.get(c.coach_id);
        return generateRecapIfDue(admin, { clientId: c.id, coachId: c.coach_id, startDate: c.start_date, today: todayIn(coach?.timeZone ?? DEFAULT_TZ, now), coachFirstName: coach?.firstName ?? "your coach" });
      }),
    );
    for (const r of results) {
      if (r.status === "fulfilled") drafted += r.value === "created" ? 1 : 0;
      else log.error("job.daily.recap_failed", { code: (r.reason as { code?: string })?.code ?? "unknown" });
    }
  }
  return drafted;
}

// --- 3b. AI: one-sentence reasons for at-risk clients ------------------------------------------------------------
/** Largest number of explanations a coach gets per day, so a big roster can't spend their whole AI budget before breakfast. */
const MAX_RISK_REASONS_PER_COACH = 10;

/**
 * For coaches who have switched AI on, puts today's strongest risk signals into one sentence each. The score and the
 * signals were already worked out by rules in the step above; the model only words them, so nothing here can change a
 * score. Skipped entirely for a coach with AI off, and per client for anyone excluded or flagged.
 */
async function explainRisks(admin: Db, coaches: Map<string, CoachInfo>, now: Date): Promise<number> {
  const { data: enabled, error } = await admin.from("coach_settings").select("coach_id").eq("ai_enabled", true).limit(5000);
  if (error) throw error;
  let explained = 0;
  for (const { coach_id: coachId } of enabled) {
    const coach = coaches.get(coachId);
    if (!coach) continue;
    const settings = await getAiSettings(admin, coachId);
    const rt = createRuntime(admin, coachId, settings);
    if (!rt) continue;
    const today = todayIn(coach.timeZone, now);
    const { data: rows, error: riskError } = await admin.from("risk_scores").select("client_id, score, level, reason, signals, scored_on, clients(full_name)").eq("coach_id", coachId).eq("scored_on", today).gte("score", 25).order("score", { ascending: false }).limit(MAX_RISK_REASONS_PER_COACH);
    if (riskError) throw riskError;
    for (const r of rows) {
      if (!(await aiAvailability(admin, coachId, r.client_id, settings)).ok) continue;
      const out = await explainRisk(rt, { id: r.client_id, fullName: r.clients?.full_name ?? "Client" }, { clientId: r.client_id, scoredOn: r.scored_on, score: r.score, level: r.level, reason: r.reason, signals: parseSignals(r.signals) });
      if (out.status === "ok" && !out.cached) explained += 1;
    }
  }
  return explained;
}

// --- 3c. weekly digests: a DRAFT per client, for the coach to approve ----------------------------------------------
/** Mondays, with Tuesday as a catch-up if the job missed a day. Drafts that already exist are left alone. */
async function draftWeeklyDigests(admin: Db, coaches: Map<string, CoachInfo>, now: Date): Promise<number> {
  const { data: settingsRows, error } = await admin.from("coach_settings").select("coach_id, digests_enabled").limit(5000);
  if (error) throw error;
  const optedOut = new Set(settingsRows.filter((s) => !s.digests_enabled).map((s) => s.coach_id));
  let drafted = 0;
  for (const coach of coaches.values()) {
    const today = todayIn(coach.timeZone, now);
    if (weekdayMon0(today) > 1 || optedOut.has(coach.id)) continue;
    const settings = await getAiSettings(admin, coach.id);
    const runtime = settings.enabled ? createRuntime(admin, coach.id, settings) : null;
    drafted += (await createDigestDrafts(admin, coach.id, digestWeekFor(today), runtime)).created;
  }
  return drafted;
}

// --- 4. safety sweep ---------------------------------------------------------------------------------------------
/**
 * The screen normally runs the moment a client submits or sends. This re-runs it over the last two days of client text,
 * so a submission that reached the database some other way (or while the app was restarting) is still caught. Flags are
 * idempotent per source, so nothing is raised twice.
 */
async function safetySweep(admin: Db, now: Date): Promise<number> {
  const since = new Date(now.getTime() - SWEEP_HOURS * 3600_000).toISOString();
  const [answers, messages, clients, journal, quick] = await Promise.all([
    admin.from("check_in_answers").select("check_in_id, client_id, value_text").eq("question_type", "text").gte("created_at", since).limit(20000),
    admin.from("messages").select("id, client_id, body").eq("sender_role", "client").gte("created_at", since).limit(20000),
    admin.from("clients").select("id, coach_id, full_name").limit(10000),
    // Only what the client chose to share. A note marked "Just for me" is never read here: it can't flag anyone to the coach.
    admin.from("journal_entries").select("id, client_id, body").eq("visibility", "coach").gte("created_at", since).limit(20000),
    admin.from("quick_logs").select("id, client_id, note").eq("visibility", "coach").not("note", "is", null).gte("created_at", since).limit(20000),
  ]);
  if (answers.error) throw answers.error;
  if (messages.error) throw messages.error;
  if (clients.error) throw clients.error;
  if (journal.error) throw journal.error;
  if (quick.error) throw quick.error;
  const clientById = new Map(clients.data.map((c) => [c.id, c]));

  const byCheckIn = new Map<string, { clientId: string; texts: string[] }>();
  for (const a of answers.data) {
    const entry = byCheckIn.get(a.check_in_id) ?? { clientId: a.client_id, texts: [] };
    if (a.value_text) entry.texts.push(a.value_text);
    byCheckIn.set(a.check_in_id, entry);
  }
  let sources = 0;
  for (const [id, { clientId, texts }] of byCheckIn) {
    const c = clientById.get(clientId);
    if (c) {
      await screenAndFlag({ coachId: c.coach_id, clientId, clientName: c.full_name, sourceType: "check_in", sourceId: id, texts });
      sources += 1;
    }
  }
  for (const m of messages.data) {
    const c = clientById.get(m.client_id);
    if (c) {
      await screenAndFlag({ coachId: c.coach_id, clientId: m.client_id, clientName: c.full_name, sourceType: "message", sourceId: m.id, texts: [m.body] });
      sources += 1;
    }
  }
  // Shared notes: urgent categories only (an injury waits for the coach to read it at release, see D-126).
  for (const [rows, sourceType] of [[journal.data.map((j) => ({ id: j.id, clientId: j.client_id, text: j.body })), "journal"], [quick.data.map((q) => ({ id: q.id, clientId: q.client_id, text: q.note })), "quick_log"]] as const) {
    for (const r of rows) {
      const c = clientById.get(r.clientId);
      if (!c) continue;
      await screenAndFlag({ coachId: c.coach_id, clientId: r.clientId, clientName: c.full_name, sourceType, sourceId: r.id, texts: [r.text], urgentOnly: true });
      sources += 1;
    }
  }
  return sources;
}

// --- 5. one summary email per person -----------------------------------------------------------------------------
const DIGEST_LABELS: Record<string, [string, string]> = {
  check_in_due: ["check-in waiting", "check-ins waiting"],
  check_in_reminder: ["check-in waiting", "check-ins waiting"],
  check_in_submitted: ["check-in to review", "check-ins to review"],
  check_in_missed: ["missed check-in", "missed check-ins"],
  new_message: ["new message", "new messages"],
  attention_flag: ["client who needs a personal follow-up", "clients who need a personal follow-up"],
  digest_ready: ["weekly summary from your coach", "weekly summaries from your coach"],
  client_left: ["client who deleted their account", "clients who deleted their account"],
  help_now: ["client who asked for help now", "clients who asked for help now"],
  recap_ready: ["recap ready to look at", "recaps ready to look at"],
  media_comment: ["comment on a workout", "comments on workouts"],
};

async function sendDigests(admin: Db, now: Date): Promise<Pick<DailyJobStats, "digestsSent" | "digestsSkipped">> {
  const since = new Date(now.getTime() - DIGEST_WINDOW_HOURS * 3600_000).toISOString();
  const { data, error } = await admin.from("notifications").select("id, recipient_id, type").is("emailed_at", null).is("read_at", null).gte("created_at", since).limit(20000);
  if (error) throw error;
  const byRecipient = new Map<string, { id: string; type: string }[]>();
  for (const n of data) byRecipient.set(n.recipient_id, [...(byRecipient.get(n.recipient_id) ?? []), n]);
  if (byRecipient.size === 0) return { digestsSent: 0, digestsSkipped: 0 };

  const { data: profiles, error: profileError } = await admin.from("profiles").select("id, email, full_name, role, email_summary").in("id", [...byRecipient.keys()]);
  if (profileError) throw profileError;
  // A client's digest carries their own coach's logo and colour.
  const brandOf = new Map<string, EmailBrand>();
  const clientProfileIds = profiles.filter((p) => p.role === "client").map((p) => p.id);
  if (clientProfileIds.length > 0) {
    const { data: owners, error: ownersError } = await admin.from("clients").select("profile_id, coaches(logo_path, brand_colour, business_name)").in("profile_id", clientProfileIds);
    if (ownersError) throw ownersError;
    for (const o of owners ?? []) {
      const coach = Array.isArray(o.coaches) ? o.coaches[0] : o.coaches;
      if (o.profile_id && coach) brandOf.set(o.profile_id, { logoUrl: logoPublicUrl(process.env.NEXT_PUBLIC_SUPABASE_URL, coach.logo_path), colour: coach.brand_colour, name: coach.business_name });
    }
  }
  const provider = getEmailProvider();
  let digestsSent = 0;
  let digestsSkipped = 0;

  for (const p of profiles) {
    const items = byRecipient.get(p.id) ?? [];
    const counts = new Map<string, number>();
    for (const i of items) counts.set(i.type, (counts.get(i.type) ?? 0) + 1);
    // Merge types that share a label (due + reminder), keep a stable order.
    const merged = new Map<string, number>();
    for (const [type, n] of counts) {
      const labels = DIGEST_LABELS[type];
      if (labels) merged.set(labels[1], (merged.get(labels[1]) ?? 0) + n);
    }
    const lines: DigestLine[] = [...merged].map(([label, count]) => ({ label: count === 1 ? singular(label) : label, count }));
    if (lines.length === 0) continue;
    if (!p.email_summary) {
      // They turned the summary email off. Mark these as handled so switching it on later doesn't send a stale one.
      digestsSkipped += 1;
      await admin.from("notifications").update({ emailed_at: now.toISOString() }).in("id", items.map((i) => i.id));
      continue;
    }

    const res = await provider.send(digestEmail({ to: p.email, appName: appName(), firstName: p.full_name.split(/\s+/)[0] || "there", lines, link: `${appUrl()}/${p.role}`, brand: brandOf.get(p.id) }));
    if (res.ok) {
      digestsSent += 1;
      await admin.from("notifications").update({ emailed_at: now.toISOString() }).in("id", items.map((i) => i.id));
    } else {
      digestsSkipped += 1; // no provider configured, or the provider refused: try again tomorrow if still unread
    }
  }
  return { digestsSent, digestsSkipped };
}

function singular(plural: string): string {
  for (const [one, many] of Object.values(DIGEST_LABELS)) if (many === plural) return one;
  return plural;
}
