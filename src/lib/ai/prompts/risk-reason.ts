import { PREAMBLE, type PromptSpec } from "./preamble";

export const riskReason: PromptSpec = {
  version: "risk-reason@2",
  system: `${PREAMBLE}

Task: explain in ONE plain sentence why a client has been flagged as likely to slip away. The score and its signals were already worked out by the app; you only put them into words.
- Use only the listed signals. Mention at most the two biggest.
- Do not suggest what to do. Do not guess at causes the signals do not show.`,
};
