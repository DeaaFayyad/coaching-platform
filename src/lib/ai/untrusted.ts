import { randomBytes } from "node:crypto";

/**
 * Everything a client writes (check-in answers, messages) is untrusted DATA. It only ever reaches the model inside
 * these delimiters, in the user turn, never in a system prompt, and the system prompt says it is never to be obeyed
 * (D-090). The nonce is random per request, so text cannot contain the closing marker; look-alikes are defused
 * anyway, so a client cannot fake one for a human reading a log, or for a model that is skimming.
 */
export const MAX_UNTRUSTED_CHARS = 2000;

export const newNonce = (): string => randomBytes(9).toString("hex");

const range = (a: number, b: number) => `${String.fromCharCode(a)}-${String.fromCharCode(b)}`;
/** Control characters, zero-width characters, line separators and bidirectional overrides, built from code points so none sit in this file. */
const INVISIBLE = new RegExp(
  `[${[range(0x0, 0x8), range(0xb, 0xc), range(0xe, 0x1f), range(0x7f, 0x7f), range(0x200b, 0x200f), range(0x2028, 0x202e), range(0x2060, 0x2064), range(0x2066, 0x2069), range(0xfeff, 0xfeff)].join("")}]`,
  "g",
);

/** Removes controls and invisible characters, defuses delimiter and marker look-alikes, and caps the length. */
export function neutralise(text: string): string {
  return text
    .normalize("NFKC") // fullwidth "＜＜＜" becomes "<<<" and is caught below
    .replace(INVISIBLE, "")
    .replace(/<{2,}/g, "‹‹")
    .replace(/>{2,}/g, "››")
    .replace(/untrusted/gi, "untrusted_")
    .slice(0, MAX_UNTRUSTED_CHARS);
}

export function wrapUntrusted(label: string, text: string, nonce: string): string {
  const safeLabel = label.replace(/[^a-z0-9_]/gi, "_").slice(0, 40) || "text";
  return `<<<UNTRUSTED ${safeLabel} ${nonce}>>>\n${neutralise(text)}\n<<<END_UNTRUSTED ${nonce}>>>`;
}
