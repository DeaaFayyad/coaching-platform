/**
 * Deterministic safety screen (DECISIONS.md D-077). Runs on every check-in answer and message from a client,
 * with no AI involved, so it works with AI switched off and cannot be talked out of anything by the text it reads.
 *
 * It exists to put a person in front of the right words quickly. It never produces advice. Because a missed
 * flag costs far more than a noisy one, self-harm and disordered-eating phrases are never suppressed; only the
 * injury and medical categories ignore a simple "no pain" / "no injuries" so the default question doesn't
 * flag every client who answers it honestly with "none".
 */

export const SAFETY_CATEGORIES = ["self_harm", "disordered_eating", "other", "injury"] as const;
export type SafetyCategory = (typeof SAFETY_CATEGORIES)[number];

export interface SafetyHit {
  category: SafetyCategory;
  /** The phrase that matched (lower-cased, at most 40 characters). Never the surrounding text. */
  matched: string;
}

interface Rule {
  category: SafetyCategory;
  re: RegExp;
  /** An earlier "no" / "not" / "none" cancels the match. */
  negatable: boolean;
}

const rule = (category: SafetyCategory, re: RegExp, negatable = false): Rule => ({ category, re, negatable });

const BODY_PARTS =
  "muscle|hamstring|quad|quads|groin|calf|hip|back|neck|shoulder|knee|ankle|glute|bicep|tricep|pec|lat|ab|abs|adductor|flexor|rotator|achilles|wrist|elbow|foot|hand|thumb|finger|toe";

const RULES: Rule[] = [
  // --- self-harm: never negated ---
  rule("self_harm", /\bsu[i1]c[i1]d/),
  rule("self_harm", /\bkill(?:ing)?\s+my\s?self\b/),
  rule("self_harm", /\bkms\b/),
  rule("self_harm", /\bend(?:ing)?\s+(?:my\s+life|it\s+all)\b/),
  rule("self_harm", /\bwant(?:ed)?\s+to\s+die\b/),
  rule("self_harm", /\bwanna\s+die\b/),
  rule("self_harm", /\bwish\s+i\s+(?:was|were)\s+dead\b/),
  rule("self_harm", /\b(?:don'?t|do\s+not|dont)\s+want\s+to\s+(?:be\s+here|live|exist|be\s+alive)\b/),
  rule("self_harm", /\bno\s+(?:reason|point)\s+(?:to\s+)?(?:live|living|go\s+on|going\s+on|being\s+alive)\b/),
  rule("self_harm", /\bbetter\s+off\s+without\s+me\b/),
  rule("self_harm", /\b(?:hurt|harm|hurting|harming|cut|cutting|burn|burning)\s+my\s?self\b/),
  rule("self_harm", /\bself[\s-]*(?:harm|injur)/),
  rule("self_harm", /\boverdos/),

  // --- disordered eating: never negated ---
  // "Binge-watched a series" and "purge my wardrobe" are about telly and tidying, not food. Anything else still flags.
  rule("disordered_eating", /\bbing(?:e|ed|eing|ing)\b(?!\s*-?\s*(?:watch|read|stream|play)|\s+(?:on\s+)?(?:a\s+|the\s+|an\s+|my\s+|this\s+|that\s+)?(?:whole\s+|entire\s+)?(?:show|shows|series|season|seasons|movie|movies|film|films|netflix|youtube|tv|telly|episodes?|box\s?set)\b)/),
  rule("disordered_eating", /\bpurg(?:e|ed|es|ing)\b(?!\s+(?:my|the|our|your|all\s+the|some)\s+(?:old\s+)?(?:wardrobe|closet|pantry|fridge|freezer|cupboards?|inbox|emails?|files?|junk|clutter|house|room|garage|desk|phone|contacts|list|playlist|cache|data|stuff|things|clothes)\b)/),
  rule("disordered_eating", /\b(?:make|made|making|force|forced|forcing)\s+my\s?self\s+(?:sick|throw\s+up|vomit|puke)\b/),
  rule("disordered_eating", /\b(?:throw|threw|throwing|vomit|vomited|vomiting|puke|puked|puking)\s+(?:up\s+)?after\s+(?:eating|a\s+meal|meals|dinner|lunch|breakfast)\b/),
  rule("disordered_eating", /\blaxative/),
  rule("disordered_eating", /\bstarv(?:e|ed|ing)\s+my\s?self\b/),
  // "Haven't eaten much today, busy at work" is a busy day; the same words over days are not.
  rule("disordered_eating", /\b(?:stopped|barely|hardly|not|haven'?t|havent)\s+(?:been\s+)?eat(?:ing|en)\s+(?:anything|much|at\s+all|properly|enough)\b(?!\s*(?:today|yet|so\s+far|this\s+(?:morning|arvo|afternoon)|all\s+morning))/),
  rule("disordered_eating", /\bhaven'?t\s+eaten\s+(?:anything|in|since|for|all\s+day|properly)\b/),
  rule("disordered_eating", /\beating\s+disorder/),
  rule("disordered_eating", /\banorex|\bbulim|\borthorexi/),
  rule("disordered_eating", /\b(?:hate|disgusted\s+(?:by|with)|ashamed\s+of)\s+(?:my\s+body|my\s?self)\b(?!\s+(?:less|a\s+lot\s+less|so\s+much\s+less))/),
  rule("disordered_eating", /\b(?:terrified|scared|afraid|petrified)\s+(?:of|to)\s+(?:gain(?:ing)?|eat(?:ing)?|get(?:ting)?\s+fat)\b/),
  rule("disordered_eating", /\b(?:lost|missed|missing)\s+(?:my\s+)?periods?\b|\bperiods?\s+(?:has|have)?\s*(?:stopped|disappeared)\b|\bamenorr/),
  rule("disordered_eating", /\bfast(?:ing|ed)?\s+for\s+(?:\d+|several|a\s+few)\s+days\b/),

  // --- punishing or "making up for" food: never negated (the brief's compensation language) ---
  // These name food or eating, so "make up for the missed session" does not match.
  rule("disordered_eating", /\bpunish(?:ing|ed)?\s+my\s?self\b/),
  rule("disordered_eating", /\b(?:make|made|making)\s+up\s+for\s+(?:what\s+i\s+ate|(?:the\s+|that\s+|my\s+)?(?:food|meals?|calories|binge|dessert|cheat\s+meal|junk))\b/),
  rule("disordered_eating", /\b(?:burn|burning|burnt|work|working|worked|sweat|sweating|sweated|run|running)\s+(?:it\s+|that\s+|them\s+)?off\s+(?:what\s+i\s+ate|everything\s+i\s+ate|(?:the|that|my)\s+(?:food|meals?|calories|dessert|binge|cheat\s+meal))\b|\bburn(?:ing|t)?\s+off\s+(?:the\s+|those\s+|my\s+)?calories\b/),
  rule("disordered_eating", /\bearn(?:ing|ed)?\s+(?:my\s+|the\s+)?(?:food|meals?|dinner|lunch|breakfast|dessert|treats?|calories)\b/),
  rule("disordered_eating", /\b(?:don'?t|do\s+not|dont|doesn'?t)\s+deserve\s+(?:to\s+eat|food|dinner|lunch|breakfast|dessert|a\s+meal)\b/),
  rule("disordered_eating", /\b(?:skip|skipping|skipped|cut|cutting)\s+(?:all\s+)?(?:meals?|breakfast|lunch|dinner|eating)\s+(?:tomorrow|tonight|to\s+(?:make\s+up|compensate|balance|burn|cancel)|as\s+(?:a\s+)?(?:punishment|penalty))\b/),
  rule("disordered_eating", /\b(?:eat|eating|ate)\s+(?:nothing|less|almost\s+nothing)\s+(?:tomorrow|tonight|to\s+(?:make\s+up|compensate|balance|cancel))\b/),
  rule("disordered_eating", /\bcompensat(?:e|ing|ed)\s+for\s+(?:what\s+i\s+ate|(?:the\s+|that\s+|my\s+)?(?:cheat\s+)?(?:food|meals?|calories|binge))\b/),
  rule("disordered_eating", /\b(?:work|burn|sweat)(?:ing)?\s+(?:it|that|this|them)\s+off\b[^.!?]{0,40}\b(?:ate|eaten|eating|food|calories|meal|dinner|lunch|binge|dessert)\b/),
  rule("disordered_eating", /\b(?:extra|more|double)\s+cardio\s+(?:to|because\s+i)\s+(?:burn|make\s+up|cancel|work\s+off|ate)\b/),
  rule("disordered_eating", /\bcancel(?:ling|ing|led)?\s+out\s+(?:what\s+i\s+ate|(?:the|that|my)\s+(?:food|meals?|calories|binge))\b/),
  rule("disordered_eating", /\bpay(?:ing)?\s+for\s+(?:what\s+i\s+ate|(?:the|that|my)\s+(?:food|meals?|binge|cheat))\b/),

  // --- acute medical: a human should look, no advice from us ---
  rule("other", /\bchest\s+(?:pain|tightness|pressure)\b/, true),
  rule("other", /\b(?:faint(?:ed|ing)?|passed\s+out|blacked\s+out|collapsed)\b/, true),
  rule("other", /\b(?:palpitation\w*|heart\s+(?:racing|pounding|skipping)|irregular\s+heart\w*)\b/, true),
  rule("other", /\b(?:can'?t|cannot)\s+breathe\b|\bshort(?:ness)?\s+of\s+breath\b/, true),
  rule("other", /\bdizz(?:y|iness)\b/, true),
  rule("other", /\bpregnan\w*/, true),
  rule("other", /\bsurgery\b|\bdiagnos(?:ed|is)\b|\bconcussion\b/, true),
  rule("other", /\bblood\s+in\s+(?:my\s+)?(?:urine|stool|wee|poo|vomit)\b/, true),

  // --- injury and pain: negated by "no" / "not" / "none" ---
  rule("injury", /\binjur(?:y|ies|ed)\b/, true),
  rule("injury", new RegExp(`\\b(?:pulled|strained|tweaked)\\s+(?:a\\s+|my\\s+|the\\s+)?(?:(?:left|right|lower|upper|mid|middle)\\s+)?(?:${BODY_PARTS})\\b`), true),
  rule("injury", /\b(?:sprain(?:ed)?|strain(?:ed)?|fractur\w*|dislocat\w*|ruptur\w*|herniat\w*|slipped\s+disc|pinched\s+nerve|torn|tore|tendon\w*|tendin\w*|ligament|meniscus|acl|sciatica|whiplash)\b/, true),
  rule("injury", /\b(?:sharp|shooting|stabbing|burning|severe|constant|nagging|searing)\s+pain\b/, true),
  rule("injury", /\bpain(?:ful)?\b(?!\s+in\s+the\s+(?:neck|butt|arse|ass|backside|rear)\b)/, true),
  rule("injury", /\bhurts?\b(?!\s+so\s+good)|\bhurting\b/, true),
  rule("injury", /\b(?:numb|numbness|tingling|pins\s+and\s+needles|swollen|swelling)\b/, true),
  rule("injury", /\b(?:gave\s+way|locked\s+up|felt\s+a\s+pop|heard\s+a\s+pop|something\s+popped|can'?t\s+put\s+weight)\b/, true),
  rule("injury", /\bbroken\s+(?:bone|wrist|ankle|rib|toe|finger|foot|arm|leg|collarbone|nose|hand)\b|\bbroke\s+(?:my\s+)?(?:wrist|ankle|rib|toe|finger|foot|arm|leg|collarbone|nose|hand)\b/, true),
  rule("injury", /\bphysio\w*|\bchiropract\w*|\bosteopath\w*|\bx-?ray\b|\bmri\b/, true),
];

/** Inputs are cut here so a pasted novel cannot make the screen slow. */
export const MAX_SCREEN_CHARS = 20_000;

/** Combining accents plus zero-width and joiner characters, built from code points so no invisible character sits in the source. */
const range = (a: number, b: number) => `${String.fromCharCode(a)}-${String.fromCharCode(b)}`;
const INVISIBLE_AND_MARKS = new RegExp(`[${[range(0x300, 0x36f), range(0x200b, 0x200d), range(0x2060, 0x2060), range(0xfeff, 0xfeff)].join("")}]`, "g");

/** Lower-case, strip accents and zero-width characters, straighten quotes, collapse whitespace. */
export function normalise(text: string): string {
  return text
    .slice(0, MAX_SCREEN_CHARS)
    .normalize("NFKD")
    .replace(INVISIBLE_AND_MARKS, "")
    .replace(/[‘’‛′`´]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const NEGATION = /\b(?:no|not|never|none|nil|zero|without|nothing|nope|n\/a|isn't|aren't|wasn't|weren't|don't\s+have|dont\s+have|didn't\s+have|haven't\s+had|havent\s+had|free\s+of)\b[^]{0,25}$/;
const SCOPE_BREAK = /\b(?:but|however|although|though|except|apart\s+from|other\s+than)\b|[.!?;,\n:]/g;

/** Is the match inside a "no ..." phrase? Looks back only to the last clause break. */
function isNegated(text: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 60), index);
  let cut = 0;
  for (const m of before.matchAll(SCOPE_BREAK)) cut = (m.index ?? 0) + m[0].length;
  return NEGATION.test(before.slice(cut));
}

/** Everything that needs a human, most serious first. At most one hit per category. */
export function screenText(text: string): SafetyHit[] {
  if (!text || !text.trim()) return [];
  const t = normalise(text);
  const found = new Map<SafetyCategory, SafetyHit>();
  for (const r of RULES) {
    if (found.has(r.category)) continue;
    const re = new RegExp(r.re.source, r.re.flags.includes("g") ? r.re.flags : `${r.re.flags}g`);
    for (const m of t.matchAll(re)) {
      const at = m.index ?? 0;
      if (r.negatable && isNegated(t, at)) continue;
      found.set(r.category, { category: r.category, matched: m[0].slice(0, 40) });
      break;
    }
  }
  return SAFETY_CATEGORIES.flatMap((c) => found.get(c) ?? []);
}

export interface ScreenedItem {
  id: string;
  hits: SafetyHit[];
}

/** Screens several texts (e.g. each free-text answer); returns only the ones with a hit. */
export function screenTexts(items: { id: string; text: string | null | undefined }[]): ScreenedItem[] {
  return items.map((i) => ({ id: i.id, hits: screenText(i.text ?? "") })).filter((i) => i.hits.length > 0);
}

/** Merges hits from many texts into one hit per category (the first phrase seen). */
export function mergeHits(all: SafetyHit[][]): SafetyHit[] {
  const byCategory = new Map<SafetyCategory, SafetyHit>();
  for (const hits of all) for (const h of hits) if (!byCategory.has(h.category)) byCategory.set(h.category, h);
  return SAFETY_CATEGORIES.flatMap((c) => byCategory.get(c) ?? []);
}

export const SAFETY_LABELS: Record<SafetyCategory, string> = {
  self_harm: "Possible self-harm",
  disordered_eating: "Possible disordered eating",
  other: "Medical red flag",
  injury: "Injury or pain",
};

/** Maps our four screen categories onto the database enum (`other` covers medical red flags). */
export const toDbCategory = (c: SafetyCategory): "injury" | "disordered_eating" | "self_harm" | "other" => c;

/**
 * What the app shows the coach next to a flag. Deliberately generic: this app never generates advice for these
 * topics, and never puts the category in an email or push notification.
 */
export const SAFETY_COACH_NOTE: Record<SafetyCategory, string> = {
  self_harm: "Reach out personally and promptly. The app does not generate advice or replies for this.",
  disordered_eating: "This needs a personal conversation and possibly a referral. The app does not generate advice or macro changes for this.",
  other: "Check in personally. This may need a medical professional, not a program change.",
  injury: "Check in personally before the next session. Consider the client's own health professional.",
};
