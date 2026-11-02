import { mergeHits, screenText, type SafetyHit } from "./screen";
import { supportLevel, type SupportLevel } from "./support";

/**
 * What the CLIENT is shown after saving a note or quick log, and whether the coach is told (D-129).
 *  - Shared with the coach: `flag` runs (it raises the coach's alert) and its hits decide what the client sees.
 *  - "Just for me": `flag` is never called. The text is screened here only so the client can be shown support on their own
 *    screen; nothing about it reaches the coach, a notification or a log.
 */
export async function supportAfterWriting(args: { text: string | null | undefined; visibility: "coach" | "private"; flag: (text: string) => Promise<SafetyHit[]> }): Promise<SupportLevel> {
  const text = args.text?.trim();
  if (!text) return null;
  if (args.visibility === "private") return supportLevel(mergeHits([screenText(text)]));
  return supportLevel(await args.flag(text));
}
