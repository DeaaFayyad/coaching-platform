import { RISK_CONFIG } from "./config";

/**
 * A deliberately small lexicon baseline for "do this client's words read as low?" (DECISIONS.md D-078). It is one
 * input worth 5 points out of 100. Phase 5's LLM theme/sentiment tagging can replace it, but the risk score must
 * keep working without AI, so this stays.
 */
const NEGATIVE = new Set(
  (
    "tired exhausted drained stressed overwhelmed anxious anxiety depressed down sad miserable hopeless unmotivated demotivated quit quitting " +
    "hate hated awful terrible horrible worst failing failed failure guilty ashamed angry frustrated frustrating struggling struggle stuck " +
    "burnt burnout lonely pointless useless worthless regret crying cry bored behind slipped lazy fed-up discouraged defeated worried"
  ).split(/\s+/),
);

const POSITIVE = new Set(
  (
    "great good amazing awesome happy strong proud motivated energised energized excited love loving enjoying enjoyed winning progress " +
    "confident fantastic brilliant stoked pumped smashed crushed better best improved improving relaxed rested consistent solid"
  ).split(/\s+/),
);

const NEGATORS = new Set(["not", "no", "never", "dont", "don't", "isnt", "isn't", "wasnt", "wasn't", "cant", "can't", "hardly", "barely", "aint"]);

export interface Sentiment {
  /** Words examined. */
  words: number;
  positive: number;
  negative: number;
  /** -1 (all negative) to 1 (all positive); 0 when there is too little to judge. */
  score: number;
}

const tokenise = (text: string) => text.toLowerCase().replace(/[‘’]/g, "'").match(/[a-z][a-z'-]*/g) ?? [];

export function sentimentOf(texts: string[]): Sentiment {
  let words = 0;
  let positive = 0;
  let negative = 0;
  for (const text of texts) {
    const tokens = tokenise(text);
    words += tokens.length;
    tokens.forEach((tok, i) => {
      const isNeg = NEGATIVE.has(tok);
      const isPos = POSITIVE.has(tok);
      if (!isNeg && !isPos) return;
      const negated = NEGATORS.has(tokens[i - 1] ?? "") || NEGATORS.has(tokens[i - 2] ?? "");
      if (isNeg !== negated) negative += 1; // a negative word, or a negated positive one ("not great")
      else positive += 1;
    });
  }
  const { minWords, minNegativeWords } = RISK_CONFIG.sentiment;
  if (words < minWords || negative < minNegativeWords) return { words, positive, negative, score: 0 };
  return { words, positive, negative, score: (positive - negative) / (positive + negative + 3) };
}
