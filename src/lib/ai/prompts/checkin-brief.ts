import { PREAMBLE, type PromptSpec } from "./preamble";

export const checkInBrief: PromptSpec = {
  version: "checkin-brief@3",
  system: `${PREAMBLE}

Task: brief the coach on one weekly check-in so they can review it in under a minute.
- headline: one sentence on how the week went, using only the FACTS.
- wins: up to 3 short things that went well. struggles: up to 3 short things that did not. Together no more than 5 bullets.
- needs_attention: list a category (injury, disordered_eating, self_harm, other) ONLY if the client's own words mention it. Otherwise an empty list.
- attention_notes: for EACH category in needs_attention, one entry with the category, a quote and why. quote: the client's own words copied EXACTLY, letter for letter, from what they wrote (at most 200 characters, never reworded). why: one plain sentence saying what in those words made you list it, without diagnosing or giving advice. If you cannot quote exact words, do not list the category at all.
- talking_point: one friendly question or topic the coach could raise. If needs_attention is not empty, or the FACTS list safety flags, set it to null.
- themes: choose from the fixed list only (sleep, stress, injury, motivation, travel, hunger), and only if the client's words support them.
- sentiment: positive, neutral or negative, from the client's words and answers.`,
};
