"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { formAction, jsonAction, UserError } from "@/lib/actions/safe-action";
import { askData } from "@/lib/ai/features/ask";
import { generateBrief } from "@/lib/ai/features/brief";
import { checkNotes } from "@/lib/ai/attention-notes";
import { draftReply } from "@/lib/ai/features/draft";
import { explainRisk } from "@/lib/ai/features/risk";
import { draftRecapCaption } from "@/lib/ai/features/recap";
import { draftCongrats, generateWeekStory, suggestQuestions } from "@/lib/ai/features/week-story";
import { aiAvailability, createRuntime, getAiSettings } from "@/lib/ai/runtime";
import { requireCoach } from "@/lib/auth/session";
import { ensureRiskScores } from "@/lib/data/risk";
import { todayIn } from "@/lib/format/au";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { aiSettingsSchema, askSchema, checkInAiSchema, congratsAiSchema, recapIdAiSchema, explainRiskSchema, rateSchema } from "@/lib/validation/ai";

/**
 * Every action here runs as the signed-in coach, with their own session, so the AI can only ever see their own clients.
 * "AI isn't available right now" comes back as ordinary data (status "unavailable"): the screen shows the reason and
 * carries on with the non-AI view. Nothing here sends anything to anyone.
 */
export const generateBriefAction = jsonAction("generateBrief", checkInAiSchema, async ({ check_in_id, fresh }) => {
  const ctx = await requireCoach();
  const db = await supabaseServer();
  const out = await generateBrief(db, ctx.coach.id, check_in_id, { fresh });
  if (out.status === "ok") {
    // A category the model found that the keyword screen didn't becomes a flag too: flags are the union of both (D-090). It keeps the
    // model's reason and, only if they really appear in what the client wrote, the client's own words it pointed to.
    const { data: ci } = await db.from("check_ins").select("client_id").eq("id", check_in_id).maybeSingle();
    if (ci && out.brief.needs_attention.length > 0) {
      const { data: written } = await db.from("check_in_answers").select("value_text").eq("check_in_id", check_in_id).eq("question_type", "text").limit(100);
      const checked = checkNotes(out.brief.needs_attention, out.brief.attention_notes ?? [], (written ?? []).map((a) => a.value_text).filter((t): t is string => !!t));
      await db.from("attention_flags").upsert(
        out.brief.needs_attention.map((category) => ({ coach_id: ctx.coach.id, client_id: ci.client_id, source_type: "check_in" as const, source_id: check_in_id, category, detected_by: "llm" as const, via: "ai" as const, ai_reason: checked.get(category)?.reason ?? null, ai_excerpt: checked.get(category)?.excerpt ?? null })),
        { onConflict: "source_type,source_id,category", ignoreDuplicates: true },
      );
      // A flag the AI raised before it kept reasons gets them now (a keyword flag is never touched).
      for (const category of out.brief.needs_attention) {
        const note = checked.get(category);
        if (note) await db.from("attention_flags").update({ ai_reason: note.reason, ai_excerpt: note.excerpt }).eq("source_type", "check_in").eq("source_id", check_in_id).eq("category", category).eq("via", "ai");
      }
      revalidatePath("/coach");
      revalidatePath("/coach/inbox");
    }
  }
  return out;
});

export const draftReplyAction = jsonAction("draftReply", checkInAiSchema, async ({ check_in_id, fresh }) => {
  const ctx = await requireCoach();
  return draftReply(await supabaseServer(), ctx.coach.id, ctx.coach.business_name || ctx.profile.full_name, check_in_id, { fresh });
});

/** The week in a few sentences, for the coach. The patterns are the rules'; this only words them. */
export const weekStoryAction = jsonAction("weekStory", checkInAiSchema, async ({ check_in_id, fresh }) => {
  const ctx = await requireCoach();
  return generateWeekStory(await supabaseServer(), ctx.coach.id, ctx.coach.business_name || ctx.profile.full_name, check_in_id, { fresh });
});

/** Questions the coach might send. A list to read and edit: nothing is sent from here. */
export const clarifyingQuestionsAction = jsonAction("clarifyingQuestions", checkInAiSchema, async ({ check_in_id, fresh }) => {
  const ctx = await requireCoach();
  return suggestQuestions(await supabaseServer(), ctx.coach.id, ctx.coach.business_name || ctx.profile.full_name, check_in_id, { fresh });
});

/** A congratulations in the coach's voice for one milestone, to edit and send. */
export const congratsDraftAction = jsonAction("congratsDraft", congratsAiSchema, async ({ client_id, key, fresh }) => {
  const ctx = await requireCoach();
  return draftCongrats(await supabaseServer(), ctx.coach.id, ctx.coach.business_name || ctx.profile.full_name, { clientId: client_id, key }, { fresh });
});

/** A caption for a draft recap, in the coach's voice, to edit. */
export const recapCaptionAiAction = jsonAction("recapCaptionAi", recapIdAiSchema, async ({ id, fresh }) => {
  const ctx = await requireCoach();
  return draftRecapCaption(await supabaseServer(), ctx.coach.id, ctx.coach.business_name || ctx.profile.full_name, id, { fresh });
});

export const askDataAction = jsonAction("askData", askSchema, async ({ question }) => {
  const ctx = await requireCoach();
  return askData(await supabaseServer(), ctx.coach.id, ctx.profile.timezone, question);
});

/** One-sentence explanation of a client's risk score, on demand. The score and signals are the rules'; this is only wording. */
export const explainRiskAction = jsonAction("explainRisk", explainRiskSchema, async ({ client_id }) => {
  const ctx = await requireCoach();
  const db = await supabaseServer();
  const settings = await getAiSettings(db, ctx.coach.id);
  const availability = await aiAvailability(db, ctx.coach.id, client_id, settings);
  if (!availability.ok) return { status: "unavailable" as const, reason: availability.reason, message: availability.message };
  const rt = createRuntime(db, ctx.coach.id, settings);
  if (!rt) return { status: "unavailable" as const, reason: "not_configured" as const, message: "AI isn't set up on this deployment." };

  const { data: client } = await db.from("clients").select("id, full_name, start_date, goal_type").eq("id", client_id).maybeSingle();
  if (!client) throw new UserError("That client wasn't found.");
  const risk = (await ensureRiskScores(db, ctx.coach.id, [client], todayIn(ctx.profile.timezone), ctx.profile.timezone)).get(client.id);
  if (!risk) return { status: "unavailable" as const, reason: "not_found" as const, message: "There's no risk score for this client yet." };
  return explainRisk(rt, { id: client.id, fullName: client.full_name }, risk);
});

/** Thumbs up (1), thumbs down (-1) or clear (0) on any AI output. */
export const rateInsightAction = jsonAction("rateInsight", rateSchema, async ({ id, rating }) => {
  await requireCoach();
  const { data, error } = await (await supabaseServer()).from("ai_insights").update({ feedback: rating === 0 ? null : rating }).eq("id", id).select("id").maybeSingle();
  if (error) rethrowDb(error, "That output wasn't found.");
  if (!data) throw new UserError("That output wasn't found.");
});

export const saveAiSettings = formAction("saveAiSettings", aiSettingsSchema, async (input) => {
  const ctx = await requireCoach();
  const db = await supabaseServer();
  const current = await getAiSettings(db, ctx.coach.id);
  if (input.ai_enabled && !current.disclosedAt && !input.acknowledge) {
    throw new UserError("Tick the box to confirm you understand how your clients' data is used before switching AI on.", { acknowledge: ["Please confirm"] });
  }
  const { error } = await db.from("coach_settings").upsert(
    {
      coach_id: ctx.coach.id,
      ai_enabled: input.ai_enabled,
      // The acknowledgement is recorded once, the first time AI is switched on, and kept.
      ai_disclosed_at: current.disclosedAt ?? (input.ai_enabled ? new Date().toISOString() : null),
      digests_enabled: input.digests_enabled,
      max_requests_per_hour: input.max_requests_per_hour,
      max_requests_per_day: input.max_requests_per_day,
      monthly_token_budget: input.monthly_token_budget,
    },
    { onConflict: "coach_id" },
  );
  if (error) rethrowDb(error);
  revalidatePath("/coach", "layout");
  return { message: input.ai_enabled ? "AI is on." : "AI is off." };
});
