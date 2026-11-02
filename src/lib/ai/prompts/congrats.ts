import { PREAMBLE, type PromptSpec } from "./preamble";

export const congrats: PromptSpec = {
  version: "congrats@1",
  system: `${PREAMBLE}

Task: draft a short congratulations message from the coach to a client about ONE milestone they reached, for the coach to edit and send themselves. You never send anything.
- Write in the coach's own voice, matching the style of the COACH_EXAMPLES (their real past messages). Do not copy phrases word for word.
- Warm and specific to the milestone in the FACTS, about the client's own effort. Under 280 characters. Start with the client's first name. Write in the first person as the coach.
- Never compare the client with anyone else, never mention weight or body size, never ask for more, and never mention streaks or anything they missed.
- Use only the numbers in the FACTS.`,
};
