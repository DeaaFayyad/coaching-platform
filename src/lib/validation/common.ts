import { z } from "zod";
import { MIN_PASSWORD_LENGTH } from "@/lib/config";
import { isYmd } from "@/lib/format/au";

/** HTML forms send "" for empty inputs; treat that as "not provided". */
export const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const requiredText = (max: number, label = "This field") =>
  z.string().trim().min(1, `${label} is required`).max(max, `Keep this under ${max} characters`);

export const optionalText = (max: number) =>
  z.preprocess(emptyToUndefined, z.string().trim().max(max, `Keep this under ${max} characters`).optional());

export const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "That email address is too long")
  .pipe(z.email("Enter a valid email address"));

export const passwordField = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(128, "Use 128 characters or fewer");

export const ymdField = z.string().refine(isYmd, "Enter a valid date");
export const optionalYmd = z.preprocess(emptyToUndefined, ymdField.optional());

export const optionalNumber = (min: number, max: number) =>
  z.preprocess(emptyToUndefined, z.coerce.number().min(min, `Must be at least ${min}`).max(max, `Must be ${max} or less`).optional());

/** Unchecked HTML checkboxes are simply absent; checked ones are "on". */
export const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

/** "vip, knee ,VIP" -> ["vip", "knee"] (trimmed, de-duplicated case-insensitively, order kept). */
export function parseTags(input: unknown): unknown {
  const parts = Array.isArray(input) ? input : typeof input === "string" ? input.split(",") : input;
  if (!Array.isArray(parts)) return parts;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts) {
    if (typeof raw !== "string") continue;
    const tag = raw.trim();
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    out.push(tag);
  }
  return out;
}

export const tagList = z.preprocess(
  parseTags,
  z.array(z.string().min(1).max(30, "Tags must be 30 characters or fewer")).max(20, "Use 20 tags or fewer"),
);

export const uuidField = z.uuid("Invalid id");

export const timezoneField = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat("en-AU", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Unknown timezone");

/**
 * Post-login redirect targets must stay inside the two app areas. Blocks open redirects
 * ("//evil.com", "https://evil.com", "/\\evil.com") and sending a client into the coach area.
 */
export function safeNextPath(next: string | null | undefined, fallback: string, role?: "coach" | "client" | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  const area = next.split(/[/?#]/)[1];
  if (area !== "coach" && area !== "client") return fallback;
  if (role && area !== role) return fallback;
  return next;
}

/** Log dates: not in the future (a day of slack for timezones) and not more than a year back. */
export function isPlausibleLogDate(date: string, today: string): boolean {
  const ms = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  const diffDays = Math.round((ms(date) - ms(today)) / 86_400_000);
  return diffDays <= 1 && diffDays >= -365;
}
