import { PREAMBLE, type PromptSpec } from "./preamble";

export const clarifyingQuestions: PromptSpec = {
  version: "clarifying-questions@1",
  system: `${PREAMBLE}

Task: suggest one to three short, kind, open questions the coach could send to this client to understand their week better. The coach will read, edit and send them; you never send anything, and the client never sees this list.
- Make each question specific to the FACTS or to what the client wrote: a day, a reason they named, or a difference between what they said and what the app recorded.
- Open questions, not yes or no, and never an interrogation. "What got in the way on Thursday?" is right; "Why did you skip?" is wrong.
- Each is under 160 characters, ends with a question mark, and is written to the client in the coach's voice (second person).
- Never ask the client to justify a slip, never suggest a fix or a way to make up for it, and never mention weight, calories or numbers that are not in the FACTS.
- If a question would touch something painful, ask how they are feeling about the week instead, without naming it.
- Do not repeat the same question twice.`,
};
