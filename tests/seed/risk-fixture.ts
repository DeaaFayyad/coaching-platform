import { buildCheckInData } from "../../scripts/seed/checkins";
import { DEMO_CLIENTS, type IdentityResult } from "../../scripts/seed/identity";
import { buildNutritionData } from "../../scripts/seed/nutrition";
import { weekdaysFor } from "../../scripts/seed/training";
import { addDays, localDate, weekdayMon0 } from "../../src/lib/format/au";
import { dayAdherence, isLoggedDay } from "../../src/lib/nutrition/adherence";
import { targetsFor, type TargetRow } from "../../src/lib/nutrition/day-type";
import { rowToEntry } from "../../src/lib/nutrition/entries";
import { dailyTotals } from "../../src/lib/nutrition/totals";
import { RISK_CONFIG } from "../../src/lib/risk/config";
import type { RiskInput } from "../../src/lib/risk/signals";
import { COACH_ID, clientId, profileId } from "./helpers";

export const identityFor = (TODAY: string): IdentityResult => ({
  coachId: COACH_ID,
  coachEmail: "coach.demo@example.com",
  clientEmails: [],
  clients: Object.fromEntries(
    DEMO_CLIENTS.map((c) => [
      c.slug,
      {
        clientId: clientId(c.slug),
        profileId: profileId(c.slug),
        archetype: c.archetype,
        startDate: addDays(TODAY, -c.startDaysAgo),
      },
    ]),
  ),
});

/** Everything the seed writes for `TODAY`, and the RiskInput each demo client should reduce to (computed the straightforward way, from the seed rows). */
export function seedRiskFixture(TODAY: string) {
  const identity = identityFor(TODAY);
  const nutrition = buildNutritionData({
    coachId: COACH_ID,
    today: TODAY,
    clients: identity.clients,
  });
  const checkins = buildCheckInData({
    coachId: COACH_ID,
    today: TODAY,
    clients: identity.clients,
  });

  /** The same reduction the app does in lib/data/risk.ts. */
  function riskInput(slug: string): RiskInput {
    const info = identity.clients[slug];
    const n = nutrition.clients.find((c) => c.slug === slug)!;
    const targetRows: TargetRow[] = n.targets.map((t) => ({
      dayType: t.day_type,
      effectiveFrom: t.effective_from,
      kcal: Number(t.kcal),
      proteinG: Number(t.protein_g),
      carbsG: Number(t.carbs_g),
      fatG: Number(t.fat_g),
      fibreG: null,
      waterMl: null,
    }));
    const weekdays = weekdaysFor(slug);
    const lookback =
      RISK_CONFIG.adherence.recentDays + RISK_CONFIG.adherence.baselineDays;
    const foodDays = Array.from({ length: lookback }, (_, i) => {
      const date = addDays(TODAY, -lookback + i);
      const entries = n.entries
        .filter((e) => e.log_date === date)
        .map((e) =>
          rowToEntry({
            ...(e as Record<string, unknown>),
            id: "x",
            created_at: "",
            updated_at: "",
            fibre_g: null,
            sugar_g: null,
            sodium_mg: null,
            flagged: false,
            flag_reason: null,
            coach_edited: false,
            edited_by: null,
            original_values: null,
            food_id: null,
            brand: null,
            provider: null,
            provider_food_id: null,
            is_quick_add: false,
          } as never),
        );
      const total = dailyTotals(
        entries.map((e) => ({ meal: e.meal, ...e.nutrients })),
      ).total;
      const targets = targetsFor(
        targetRows,
        weekdays.includes(weekdayMon0(date)) ? "training" : "rest",
        date,
      );
      const logged = isLoggedDay({ entryCount: entries.length, total });
      return {
        date,
        logged,
        adherence:
          targets && logged ? dayAdherence(total, targets).score : null,
      };
    });
    const clientMessages = checkins.messages.filter(
      (m) => m.client_id === info.clientId && m.sender_role === "client",
    );
    const lastMessage = clientMessages
      .map((m) => String(m.created_at))
      .sort()
      .pop();
    return {
      today: TODAY,
      clientSince: info.startDate,
      goalType: DEMO_CLIENTS.find((c) => c.slug === slug)!.goalType,
      checkIns: checkins.checkIns
        .filter((c) => c.client_id === info.clientId)
        .map((c) => ({
          dueOn: c.due_on,
          state: c.state as "pending" | "submitted" | "missed",
        })),
      foodDays,
      weights: n.metrics
        .filter((m) => m.weight_kg != null)
        .map((m) => ({ date: m.measured_on, weightKg: Number(m.weight_kg) })),
      lastClientMessageOn: lastMessage
        ? localDate(lastMessage, "Australia/Sydney")
        : null,
      recentClientTexts: clientMessages.map((m) => m.body ?? ""),
    };
  }

  const expected = Object.fromEntries(DEMO_CLIENTS.map((c) => [c.slug, riskInput(c.slug)])) as Record<string, RiskInput>;
  return { identity, nutrition, checkins, expected };
}

