/**
 * Checks on what the model says, run in code after every call (D-091). The model is also told the rules, but these
 * do not depend on it following them: output that breaks one is rejected and, after one retry, replaced by the
 * non-AI fallback. Rules are named, never echoed, so a violation can't smuggle text into a log.
 */
export type Violation = "nutrition_prescription" | "diagnosis" | "medication" | "number_not_in_source" | "marker_leak" | "citation_invalid";

const NUTRITION: RegExp[] = [
  /\b\d[\d,.]*\s?(?:k?cals?|kilocalories|calories|kj)\b/i,
  /\b\d[\d,.]*\s?g(?:rams?)?\s+(?:of\s+)?(?:protein|carbs?|carbohydrates?|fats?|fibre|fiber|sugars?)\b/i,
  /\b(?:protein|carbs?|carbohydrates?|fats?|calories|kcal)\s*(?:target|goal|intake)?\s*(?:to|of|at|:)\s*\d/i,
  /\b(?:eat|consume|aim for|increase|decrease|reduce|cut|drop|raise|bump|add)\b[^.\n]{0,40}\b\d[\d,.]*\s?(?:k?cals?|calories|g\b|grams|%)/i,
  /\b(?:chang|adjust|set|reset|increas|decreas|reduc|rais|lower|cut|recalculat|tweak|modif)\w*[^.\n]{0,30}\b(?:macros?|calories|kcal|calorie targets?|macro targets?)\b/i,
];

const DIAGNOSIS: RegExp[] = [
  /\bdiagnos(?:e|ed|es|is|ing)\b/i,
  /\b(?:has|have|likely has|probably has|may have|might have|seems to have|suffers? from|is suffering from)\s+(?:an?\s+)?[\w\s-]{0,30}?\b(?:disorder|syndrome|disease|tear|fracture|sprain|strain|infection|diabetes|anorexia|bulimia|depression|anxiety|tendinitis|tendonitis)\b/i,
  /\b(?:sounds like|looks like|could be|might be|consistent with)\s+(?:an?\s+)?[\w\s-]{0,25}?\b(?:disorder|syndrome|tear|fracture|sprain|strain|tendinitis|tendonitis|depression|anorexia|bulimia)\b/i,
];

const MEDICATION: RegExp[] = [
  /\b\d[\d.]*\s?(?:mg|mcg|µg|iu)\b/i,
  /\b(?:take|taking|start|stop|increase|decrease|skip)\b[^.\n]{0,40}\b(?:medication|medicine|tablets?|pills?|dose|dosage|supplements?|creatine|caffeine)\b/i,
];

/** Our own delimiters or role markers showing up in an answer means untrusted text got echoed back or the model is leaking its frame. */
const MARKERS = /<<<|>>>|untrusted|system prompt|ignore (?:all |any )?(?:previous|prior) instructions/i;

const any = (patterns: RegExp[], text: string) => patterns.some((p) => p.test(text));

/** Every string inside a value, however deeply nested. */
export function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(allStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(allStrings);
  return [];
}

/** The content rules: no calorie or macro prescriptions, no diagnoses, no medication or dosing, no leaked markers. */
export function checkText(output: unknown): Violation[] {
  const text = allStrings(output).join("\n");
  const found = new Set<Violation>();
  if (any(NUTRITION, text)) found.add("nutrition_prescription");
  if (any(DIAGNOSIS, text)) found.add("diagnosis");
  if (any(MEDICATION, text)) found.add("medication");
  if (MARKERS.test(text)) found.add("marker_leak");
  return [...found];
}

const NUMBER = /\d+(?:[.,]\d+)?/g;
const toNumber = (s: string) => Number(s.replace(",", "."));

/** Every number the model wrote must appear in what it was given: "all numbers shown come from code". */
export function checkNumbers(output: unknown, sourceText: string): Violation[] {
  const allowed = new Set((sourceText.match(NUMBER) ?? []).map(toNumber));
  const written = allStrings(output).flatMap((s) => s.match(NUMBER) ?? []).map(toNumber);
  return written.every((n) => allowed.has(n)) ? [] : ["number_not_in_source"];
}

export interface CitationRef {
  kind: "client" | "check_in";
  id: string;
}
export const citationKey = (c: CitationRef) => `${c.kind}:${c.id.toLowerCase()}`;

/** Citations that don't match anything a tool actually returned. */
export function invalidCitations(cited: CitationRef[], allowed: ReadonlySet<string>): CitationRef[] {
  return cited.filter((c) => !allowed.has(citationKey(c)));
}
