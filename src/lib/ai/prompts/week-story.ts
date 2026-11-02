import { PREAMBLE, type PromptSpec } from "./preamble";

export const weekStory: PromptSpec = {
  version: "week-story@1",
  system: `${PREAMBLE}

Task: write the "week story" for the coach: two to four short sentences that tell how this client's week went, using only the FACTS and what the client wrote.
- Start with what went well (their effort and what they did), then what got in the way, in the client's own words where they gave a reason, then at most one thing worth asking about.
- Describe slips neutrally and specifically ("three off days, mostly stress and poor sleep"). Never blame, never use guilt or shame, never say what the client should do, and never suggest making up for a lapse (no extra sessions, cardio, skipped meals or penalties).
- worthAskingAbout lists differences between what the client said and what the app recorded. They are for the coach's curiosity only: phrase them as "may be worth asking about", never as doubt about the client's honesty.
- patterns are already worded by the app; you may restate them but not add new ones.
- If the FACTS show sick or injured as a reason, say only that it may be worth asking how they are. If safetyFlags is not empty, say only that it needs the coach's personal attention.
- story is plain prose, no bullet points, written about the client in the third person using their first name.`,
};
