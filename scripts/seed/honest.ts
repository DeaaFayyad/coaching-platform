/**
 * Part 2 demo data: the Progress Hub settings, honest quick logs, sealed and "Just for me" notes, a few released recaps with
 * shares, and a month or two of engagement events. Deterministic and shaped by each client's story:
 *
 *   Mia     steady and proud     reliable logs, a Saturday off for a social event, a private note, recaps she has shared
 *   Liam    steady               solid logs, a released recap
 *   Priya   shift worker         poor sleep behind her off days; logs at 9:30pm
 *   Jack    steady, sore knee    names "sick or injured" once
 *   Chloe   brand new            a few logs in her first fortnight, and no hub goal yet (so she sees the setup)
 *   Ben     plateau              off days cluster at weekends (a rule-found pattern)
 *   Olivia  slipping, stressed   a run of off days, says "on plan" on days no session was logged (the "worth a conversation" note),
 *                                a note shared and a private one, and she tapped "Let Jordan know" on the private one: the
 *                                consented path, shown to the coach as "Asked for a personal check-in" with no words from the note
 *   Mia     keeps a "Just for me" note about the scale; nothing about it reaches the coach, and she has no flag
 *   Noah    gone quiet           three logs in three weeks
 *
 * Milestones and the day-30/60/90 recap DRAFTS are made by the real code (open a client's progress page, or run
 * `npm run job:daily`), not hand-written here, so the demo exercises it.
 */
import { addDays, weekdayMon0, type YMD } from "../../src/lib/format/au";
import type { TablesInsert } from "../../src/lib/db/types";
import { toJson } from "../../src/lib/db/json";
import type { LogReason, LogState } from "../../src/lib/honest/constants";
import type { RecapStats } from "../../src/lib/recaps/stats";
import { stableId } from "./checkins";
import { notify } from "../../src/lib/notifications/content";
import { bulkInsert } from "./db";
import type { IdentityResult } from "./identity";
import { rng, type SeedContext } from "./types";

type Clients = IdentityResult["clients"];
export interface HonestInput {
  coachId: string;
  today: YMD;
  clients: Clients;
}

export interface HonestData {
  hub_preferences: TablesInsert<"hub_preferences">[];
  hub_notes: TablesInsert<"hub_notes">[];
  quick_logs: TablesInsert<"quick_logs">[];
  journal_entries: TablesInsert<"journal_entries">[];
  recaps: TablesInsert<"recaps">[];
  recap_shares: TablesInsert<"recap_shares">[];
  analytics_events: TablesInsert<"analytics_events">[];
  /** Only ever a flag the client asked for. A flag made from a "Just for me" note by the rules is refused by the database. */
  attention_flags: TablesInsert<"attention_flags">[];
  notifications: TablesInsert<"notifications">[];
}

const id = (...p: (string | number)[]) => stableId("honest", ...p);
const at = (date: YMD, hhmm = "09:00") => `${date}T${hhmm}:00+00:00`;
const seedNum = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

interface L {
  ago: number;
  t?: LogState | null;
  n?: LogState | null;
  r?: LogReason[];
  note?: string;
  priv?: boolean;
}
const ON: LogState = "on_plan";
const MOSTLY: LogState = "mostly";
const OFF: LogState = "off";

/** The notes people actually write: short, plain, a bit human. */
const NOTES = ["Tired but got it done", "Birthday dinner, enjoyed it", "Long day, ate on the run", "Felt strong today", "Slept badly, kept it easy", "Busy at work, squeezed it in"];

/** Hand-shaped logs for the clients whose story matters; a gentle random mix for the steady ones. */
function logsFor(slug: string, today: YMD): L[] {
  const rand = rng(seedNum(`quick:${slug}`));
  const steady = (days: number, offRate: number, reasons: LogReason[]): L[] =>
    Array.from({ length: days }, (_, i) => i + 1)
      .filter(() => rand() > 0.12)
      .map((ago) => {
        const r = rand();
        const off = r < offRate;
        const mostly = !off && r < offRate + 0.22;
        return { ago, t: off ? OFF : mostly ? MOSTLY : ON, n: off ? OFF : mostly ? MOSTLY : ON, r: off || mostly ? [reasons[Math.floor(rand() * reasons.length)]] : [], note: off ? NOTES[Math.floor(rand() * NOTES.length)] : rand() < 0.15 ? NOTES[Math.floor(rand() * NOTES.length)] : undefined, priv: rand() < 0.1 };
      });

  switch (slug) {
    case "mia":
      return [...steady(21, 0.05, ["social_event", "busy"]), { ago: 1, t: ON, n: ON, note: "Felt strong today" }, { ago: 2, t: ON, n: ON }].filter((l, i, a) => a.findIndex((x) => x.ago === l.ago) === i);
    case "liam":
      return steady(21, 0.04, ["busy", "travel"]);
    case "priya":
      return steady(18, 0.3, ["poor_sleep", "poor_sleep", "busy"]).map((l) => (l.t === OFF ? { ...l, r: ["poor_sleep" as LogReason], note: "Night shift, barely slept" } : l));
    case "jack": {
      const base = steady(16, 0.06, ["busy"]).filter((l) => l.ago !== 6);
      return [...base, { ago: 6, t: OFF, n: ON, r: ["sick_injured"], note: "Knee tight after the long run, so I rested it" }];
    }
    case "chloe":
      return [1, 2, 3, 5, 6].map((ago) => ({ ago, t: ago === 3 ? MOSTLY : ON, n: ON, note: ago === 1 ? "First week done!" : undefined }));
    case "ben": {
      // Off days land on weekends, with the same reason: a pattern the rules find.
      const out: L[] = [];
      for (let ago = 1; ago <= 21; ago++) {
        const wd = weekdayMon0(addDays(today, -ago));
        out.push(wd >= 5 ? { ago, t: ON, n: OFF, r: ["social_event"], note: ago % 2 ? "Weekend away" : undefined } : { ago, t: ON, n: ON });
      }
      return out;
    }
    case "olivia":
      return [
        { ago: 14, t: ON, n: ON },
        { ago: 12, t: OFF, n: MOSTLY, r: ["stress"], note: "Deadline week" },
        { ago: 11, t: OFF, n: OFF, r: ["stress", "poor_sleep"] },
        { ago: 10, t: OFF, n: OFF, r: ["stress"], note: "Not myself this week" },
        { ago: 8, t: MOSTLY, n: MOSTLY, r: ["busy"] },
        // She says training was on plan on days no session was logged: the app notes it for her coach, kindly.
        { ago: 5, t: ON, n: ON },
        { ago: 4, t: ON, n: MOSTLY, r: ["stress"] },
        { ago: 2, t: OFF, n: OFF, r: ["stress", "low_motivation"], priv: true, note: "Honestly flat. Not ready to talk about it yet." },
      ];
    case "noah":
      return [{ ago: 19, t: ON, n: MOSTLY }, { ago: 13, t: MOSTLY, n: MOSTLY, r: ["poor_sleep"] }, { ago: 7, t: OFF, n: MOSTLY, r: ["poor_sleep", "low_motivation"] }];
    default:
      return [];
  }
}

export function buildHonestData(input: HonestInput): HonestData {
  const { today } = input;
  const out: HonestData = { hub_preferences: [], hub_notes: [], quick_logs: [], journal_entries: [], recaps: [], recap_shares: [], analytics_events: [], attention_flags: [], notifications: [] };
  const slugs = Object.keys(input.clients);

  // --- hub settings: some chosen by the client, some defaults from the coach, and Chloe has none yet ------------------
  const prefs: Record<string, { goal: string; metrics: string[]; by: "client" | "coach"; time?: string }> = {
    mia: { goal: "Feel strong and confident for the wedding", metrics: ["strength", "consistency", "body"], by: "client", time: "20:00" },
    liam: { goal: "Deadlift 200 kg", metrics: ["strength", "nutrition", "consistency"], by: "client" },
    priya: { goal: "Stay strong through a busy job", metrics: ["consistency", "habits", "strength"], by: "coach", time: "21:30" },
    jack: { goal: "Run a sub-4 hour marathon", metrics: ["consistency", "strength", "habits"], by: "coach" },
    ben: { goal: "Get below 90 kg", metrics: ["strength", "consistency", "body"], by: "coach" },
    olivia: { goal: "Lose 6 kg and feel confident again", metrics: ["consistency", "strength", "body"], by: "coach" },
    noah: { goal: "Put on 5 kg of muscle", metrics: ["strength", "consistency", "nutrition"], by: "coach" },
  };
  for (const [slug, p] of Object.entries(prefs)) {
    if (!input.clients[slug]) continue;
    out.hub_preferences.push({ client_id: input.clients[slug].clientId, main_goal: p.goal, headline_metrics: p.metrics, chosen_by: p.by, ...(p.time ? { quick_log_time: p.time } : {}) });
  }

  const notes: [string, number, string][] = [
    ["mia", 6, "That squat PB was the best I've seen from you. Keep going."],
    ["liam", 14, "Months of showing up, and it shows. Proud of you."],
  ];
  for (const [slug, ago, body] of notes) if (input.clients[slug]) out.hub_notes.push({ id: id("note", slug), client_id: input.clients[slug].clientId, coach_id: input.coachId, body, created_at: at(addDays(today, -ago), "03:00") });

  // --- quick logs ---------------------------------------------------------------------------------------------------------
  for (const slug of slugs) {
    for (const l of logsFor(slug, today)) {
      const date = addDays(today, -l.ago);
      out.quick_logs.push({
        id: id("quick", slug, date),
        client_id: input.clients[slug].clientId,
        log_date: date,
        training: l.t ?? null,
        nutrition: l.n ?? null,
        reasons: l.r ?? [],
        note: l.note ?? null,
        visibility: l.priv ? "private" : "coach",
        created_at: at(date, "10:30"),
      });
    }
  }

  // --- journal: shared (some old enough to be read at check-in, one recent), and some just for them -----------------------------
  const journal: [string, number, string, boolean][] = [
    ["mia", 12, "Week away at my sister's, ate out most nights but kept training. Felt good about it.", false],
    ["mia", 3, "Nervous about the dress fitting. Trying not to obsess over the scale.", true],
    ["priya", 9, "Rostered on nights again. Sleep is the thing I'd change if I could.", false],
    ["jack", 7, "Left knee felt tight after the long run. Backed off the lunges.", false],
    ["ben", 10, "Scale hasn't moved in weeks. Frustrated but I'm sticking with it.", false],
    ["olivia", 9, "Work is a lot. I'm skipping sessions and feeling bad about it.", false],
    ["olivia", 0, "I think I need to tell Jordan how hard this month has been.", false],
    ["olivia", 3, "Some days I just don't want to be seen. Not ready to share this one.", true],
  ];
  for (const [slug, ago, body, priv] of journal) if (input.clients[slug]) out.journal_entries.push({ id: id("journal", slug, ago), client_id: input.clients[slug].clientId, body, visibility: priv ? "private" : "coach", themes: priv ? [] : slug === "jack" ? ["injury"] : slug === "priya" ? ["sleep"] : ["stress"], created_at: at(addDays(today, -ago), ago === 0 ? "08:00" : "11:00") });

  // Olivia tapped "Let Jordan know" after the app showed her support numbers for her private note. That is the one way a private
  // note reaches the coach: a flag with no words in it ("Asked for a personal check-in"), and the note itself stays unreadable.
  const olivia = input.clients.olivia;
  if (olivia) {
    const flagId = id("flag", "olivia", "asked");
    out.attention_flags.push({ id: flagId, coach_id: input.coachId, client_id: olivia.clientId, source_type: "journal", source_id: id("journal", "olivia", 3), category: "other", detected_by: "rules", via: "request", matched: "asked for help", status: "open", created_at: at(addDays(today, -2), "09:15") });
    const n = notify.attentionFlag("Olivia Brown", olivia.clientId);
    out.notifications.push({ id: id("notif", "flag", flagId), recipient_id: input.coachId, type: n.type, title: n.title, body: n.body, link: n.link, data: { client_id: olivia.clientId }, created_at: at(addDays(today, -2), "09:15") });
  }

  // --- recaps already released and shared (the day-90 and monthly drafts come from the daily job) -------------------------------
  const recap = (slug: string, day: number, over: Partial<RecapStats>, caption: string): void => {
    const c = input.clients[slug];
    if (!c) return;
    const periodStart = addDays(c.startDate, day - 30);
    const periodEnd = addDays(c.startDate, day - 1);
    const stats: RecapStats = { dayNumber: day, periodStart, periodEnd, sessions: 13, kgLifted: 38500, totalSessions: 13 * (day / 30), totalKgLifted: 38500 * (day / 30), weeksWithCoach: Math.round(day / 7), checkIns: Math.round(day / 7) - 1, lift: { name: "Back Squat", thenKg: 52, nowKg: 58.5, deltaKg: 6.5 }, prs: [{ name: "Back Squat", on: addDays(periodStart, 12) }], milestones: ["Your 10th workout"], goodWeeks: 4, weeksInPeriod: 4, weight: { thenKg: 81.2, nowKg: 79.8, deltaKg: -1.4 }, hasPhotos: true, ...over };
    const rid = id("recap", slug, day);
    out.recaps.push({ id: rid, client_id: c.clientId, coach_id: input.coachId, day_number: day, period_start: periodStart, period_end: periodEnd, stats: toJson(stats), caption, caption_ai: false, status: "released", released_at: at(addDays(periodEnd, 2), "01:00"), created_at: at(addDays(periodEnd, 1), "19:00") });
    out.analytics_events.push({ id: id("ev", "recap_generated", slug, day), user_id: input.coachId, client_id: c.clientId, name: "recap_generated", props: { day }, created_at: at(addDays(periodEnd, 1), "19:00") });
    out.analytics_events.push({ id: id("ev", "recap_released", slug, day), user_id: input.coachId, client_id: c.clientId, name: "recap_released", props: { day }, created_at: at(addDays(periodEnd, 2), "01:00") });
  };
  recap("mia", 30, {}, "30 days in with Jordan: 13 workouts and 38,500 kg lifted, and your back squat is up 6.5 kg. Showing up week after week.");
  recap("mia", 60, { sessions: 15, kgLifted: 45200, lift: { name: "Back Squat", thenKg: 58.5, nowKg: 62.5, deltaKg: 4 }, milestones: ["Your 25th workout", "A new squat PB"] }, "60 days in with Jordan: 15 workouts, 45,200 kg lifted and a new squat PB. Proud of you.");
  recap("liam", 90, { sessions: 16, kgLifted: 71000, lift: { name: "Deadlift", thenKg: 150, nowKg: 164, deltaKg: 14 }, milestones: ["Your 50th workout"], weight: null }, "90 days in with Jordan: 16 workouts and your deadlift is up 14 kg. Consistency is the whole game.");
  const shares: [string, number, number][] = [["mia", 30, 2], ["mia", 60, 1]];
  for (const [slug, day, n] of shares) for (let k = 0; k < n; k++) if (input.clients[slug]) out.recap_shares.push({ id: id("share", slug, day, k), recap_id: id("recap", slug, day), client_id: input.clients[slug].clientId, created_at: at(addDays(addDays(input.clients[slug].startDate, day), k + 1), "08:30") });
  for (const s of out.recap_shares) {
    const slug = slugs.find((x) => input.clients[x].clientId === s.client_id) as string;
    out.analytics_events.push({ id: id("ev", s.id as string), user_id: input.clients[slug].profileId, client_id: s.client_id, name: "recap_shared", props: {}, created_at: s.created_at });
  }

  // --- engagement: how each story uses the app (client events only count as activity) ---------------------------------------------
  const activity: Record<string, { opens: number; hub: number; days: number }> = {
    mia: { opens: 0.9, hub: 0.4, days: 60 },
    liam: { opens: 0.85, hub: 0.3, days: 60 },
    priya: { opens: 0.6, hub: 0.2, days: 60 },
    jack: { opens: 0.65, hub: 0.2, days: 60 },
    chloe: { opens: 0.8, hub: 0.3, days: 10 },
    ben: { opens: 0.7, hub: 0.25, days: 60 },
    olivia: { opens: 0.3, hub: 0.05, days: 60 },
    noah: { opens: 0.08, hub: 0, days: 60 },
  };
  for (const slug of slugs) {
    const a = activity[slug];
    if (!a) continue;
    const rand = rng(seedNum(`events:${slug}`));
    const c = input.clients[slug];
    // A slipping client is busy early on and quiet lately: activity fades toward today.
    const fade = (ago: number) => (slug === "olivia" || slug === "noah" ? Math.min(1, ago / 25) : 1);
    for (let ago = 0; ago < a.days; ago++) {
      const date = addDays(today, -ago);
      if (date < c.startDate) continue;
      const f = fade(ago);
      if (rand() < a.opens * f + (slug === "olivia" || slug === "noah" ? 0 : 0)) out.analytics_events.push({ id: id("ev", "open", slug, date), user_id: c.profileId, client_id: c.clientId, name: "app_opened", props: {}, created_at: at(date, "08:15") });
      if (rand() < a.hub * f) out.analytics_events.push({ id: id("ev", "hub", slug, date), user_id: c.profileId, client_id: c.clientId, name: "hub_viewed", props: {}, created_at: at(date, "08:20") });
    }
  }
  // Shared quick logs and notes leave an event (a private one leaves none, so the coach can't tell it exists).
  for (const q of out.quick_logs) if (q.visibility === "coach") out.analytics_events.push({ id: id("ev", "ql", q.id as string), user_id: input.clients[slugs.find((s) => input.clients[s].clientId === q.client_id) as string].profileId, client_id: q.client_id, name: "quick_log_completed", props: {}, created_at: q.created_at });
  for (const j of out.journal_entries) if (j.visibility === "coach") out.analytics_events.push({ id: id("ev", "jn", j.id as string), user_id: input.clients[slugs.find((s) => input.clients[s].clientId === j.client_id) as string].profileId, client_id: j.client_id, name: "journal_entry_created", props: {}, created_at: j.created_at });
  if (input.clients.mia) out.analytics_events.push({ id: id("ev", "congrats", "mia"), user_id: input.coachId, client_id: input.clients.mia.clientId, name: "coach_congrats_sent", props: {}, created_at: at(addDays(today, -5), "02:00") });
  return out;
}

export async function seedHonest(ctx: SeedContext, identity: IdentityResult, today: YMD): Promise<void> {
  const { admin } = ctx;
  const data = buildHonestData({ coachId: identity.coachId, today, clients: identity.clients });
  const clientIds = Object.values(identity.clients).map((c) => c.clientId);

  const wipe = async (run: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await run;
    if (error) throw new Error(error.message);
  };
  // Reseeding regenerates this module's data. Milestones are left alone: the app's own code finds and keeps them.
  await wipe(admin.from("recap_shares").delete().in("client_id", clientIds));
  await wipe(admin.from("recaps").delete().in("client_id", clientIds));
  await wipe(admin.from("quick_logs").delete().in("client_id", clientIds));
  await wipe(admin.from("journal_entries").delete().in("client_id", clientIds));
  await wipe(admin.from("hub_notes").delete().in("client_id", clientIds));
  await wipe(admin.from("hub_preferences").delete().in("client_id", clientIds));
  await wipe(admin.from("analytics_events").delete().in("client_id", clientIds));
  await wipe(admin.from("attention_flags").delete().in("client_id", clientIds).eq("via", "request"));

  await bulkInsert(admin, "hub_preferences", data.hub_preferences);
  await bulkInsert(admin, "hub_notes", data.hub_notes);
  await bulkInsert(admin, "quick_logs", data.quick_logs);
  await bulkInsert(admin, "journal_entries", data.journal_entries);
  await bulkInsert(admin, "recaps", data.recaps);
  await bulkInsert(admin, "recap_shares", data.recap_shares);
  await bulkInsert(admin, "analytics_events", data.analytics_events);
  await bulkInsert(admin, "attention_flags", data.attention_flags);
  await bulkInsert(admin, "notifications", data.notifications);
  const priv = data.quick_logs.filter((q) => q.visibility === "private").length + data.journal_entries.filter((j) => j.visibility === "private").length;
  console.log(`    ${data.quick_logs.length} quick logs, ${data.journal_entries.length} notes (${priv} marked just for me), ${data.recaps.length} recaps, ${data.analytics_events.length} usage events`);
}
