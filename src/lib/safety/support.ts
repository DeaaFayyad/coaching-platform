import { SUPPORT } from "@/lib/honest/constants";
import type { SafetyHit } from "./screen";

/**
 * What a client is shown, straight away, when what they wrote suggests they may need more than a coach (D-129). This
 * is the app being honest about what it is: a coaching tool, not a crisis service. It shows numbers and a person to
 * talk to; it never gives advice, never replies with a script, and never decides anything for the client.
 */
export type SupportLevel = "crisis" | "eating" | null;

export function supportLevel(hits: SafetyHit[]): SupportLevel {
  if (hits.some((h) => h.category === "self_harm")) return "crisis";
  if (hits.some((h) => h.category === "disordered_eating")) return "eating";
  return null;
}

export interface SupportLine {
  name: string;
  phone: string;
  tel: string;
  note: string;
}

/** Numbers to show for a level. Lifeline and 000 for crisis; eating and body-image support for the eating level. */
export function supportLines(level: Exclude<SupportLevel, null>): SupportLine[] {
  if (level === "crisis") return [SUPPORT.lifeline, SUPPORT.emergency];
  return [{ name: "Butterfly National Helpline", phone: "1800 33 4673", tel: "tel:1800334673", note: "Eating disorders and body image, 8am to midnight, every day (AEST)" }, SUPPORT.lifeline];
}

export const SUPPORT_HEADINGS: Record<Exclude<SupportLevel, null>, { title: string; body: string }> = {
  crisis: { title: "You don't have to carry this alone", body: "What you wrote sounds really heavy. Please talk to someone now. This app is a coaching tool, not a crisis service, so it can't be the one to help in an emergency." },
  eating: { title: "Thanks for being honest about this", body: "Some of this sounds hard, and there is real help for it. You deserve support from a person, not a plan." },
};
