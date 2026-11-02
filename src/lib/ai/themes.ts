import { sentimentOf } from "@/lib/risk/sentiment";

/** The fixed taxonomy the AI is held to (f). The keyword matcher is both its fallback and a cross-check. */
export const THEMES = ["sleep", "stress", "injury", "motivation", "travel", "hunger"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_LABELS: Record<Theme, string> = { sleep: "Sleep", stress: "Stress", injury: "Injury or pain", motivation: "Motivation", travel: "Travel", hunger: "Hunger" };

const KEYWORDS: Record<Theme, RegExp> = {
  sleep: /\b(?:sleep|slept|sleeping|insomnia|tired|exhaust\w*|rest(?:ed)?|bed\s?time|nap)\b/i,
  stress: /\b(?:stress\w*|overwhelm\w*|anxi\w*|deadline|pressure|burn(?:ed|t)?\s?out|busy|swamped)\b/i,
  injury: /\b(?:injur\w*|pain\w*|sore|strain\w*|sprain\w*|niggle\w*|hurts?|tweak\w*|physio)\b/i,
  motivation: /\b(?:motivat\w*|unmotivat\w*|can'?t be bothered|lazy|struggl\w*|quit\w*|give up|discouraged|enjoy\w*|excited|stuck)\b/i,
  travel: /\b(?:travel\w*|holiday|trip|flight|away|hotel|vacation|interstate|overseas)\b/i,
  hunger: /\b(?:hungry|hunger|starving|cravings?|appetite|snack\w*|binge\w*)\b/i,
};

/** Themes mentioned in a piece of text. Deterministic, English only. */
export function detectThemes(text: string): Theme[] {
  return THEMES.filter((t) => KEYWORDS[t].test(text));
}

export type Sentiment = "positive" | "neutral" | "negative";

/** Word-list sentiment; the same baseline the risk score uses, so the two never disagree about what "low" means. */
export function detectSentiment(texts: string[]): Sentiment {
  const s = sentimentOf(texts);
  return s.score <= -0.25 ? "negative" : s.positive >= 3 && s.negative === 0 ? "positive" : "neutral";
}
