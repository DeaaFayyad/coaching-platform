import { PREAMBLE, type PromptSpec } from "./preamble";

export const weeklyDigest: PromptSpec = {
  version: "weekly-digest@1",
  system: `${PREAMBLE}

Task: write the wording of a short weekly summary that the coach will review, edit and then send to the client. The statistics are computed by the app and shown separately; you only add words.
- headline: one warm sentence about the week.
- wins: up to 3 specific things that went well, from the STATS.
- focus: up to 2 gentle things to carry into next week, from the STATS. No instructions about food amounts, training loads or medical matters.
- Speak to the client directly ("you"). Only use numbers that appear in the STATS.`,
};
