/**
 * The tone safeguard (D-135). A lapse is information, not a failing, and the worst thing a reply can do to someone who
 * has just admitted to one is shame them or tell them to make up for it. This finds the phrases that do that, in two
 * places: as a gentle hint under the coach's own reply box, and as a hard rule on anything the AI writes (a reply that
 * breaks it is rejected like any other guard failure). Plain pattern matching: no model, so it cannot be argued with.
 */
export type ToneIssueId = "shame" | "pressure" | "compensation" | "streak" | "food_moralising";

export interface ToneIssue {
  id: ToneIssueId;
  /** What matched, lower-cased and trimmed (never the surrounding text). */
  matched: string;
  /** A kinder way to say it, for the coach. */
  suggestion: string;
}

interface ToneRule {
  id: ToneIssueId;
  re: RegExp;
  suggestion: string;
  /** Rejected when an AI writes it. Advisory-only rules are shown to a human but never block. */
  blocksAi: boolean;
}

const RULES: ToneRule[] = [
  {
    id: "shame",
    blocksAi: true,
    suggestion: "Describe what happened without judging it, then ask what got in the way. For example: \"That sounds like a tough week. What got in the way?\"",
    re: /\b(?:disappoint(?:ed|ing|ment)|let (?:yourself|me|the team|everyone) down|no excuses|stop making excuses|you failed|you(?:'re| are) (?:so |really )?(?:lazy|weak|pathetic|a failure)|\blazy\b|should be ashamed|shame on you|pathetic|you gave up|you quit|slacking|slacked off)\b/i,
  },
  {
    id: "pressure",
    blocksAi: true,
    suggestion: "Invite instead of instructing. For example: \"What would make this week feel doable?\"",
    re: /\b(?:you (?:need|have|must|ought) to (?:get back|try harder|step it up|do better|be more disciplined|buckle down|pull your socks up)|get your act together|try harder|step it up|no more (?:skipping|missing)|you should have|why didn'?t you|be more disciplined|pull your socks up)\b/i,
  },
  {
    id: "compensation",
    blocksAi: true,
    suggestion: "Don't link a lapse to a penalty or a make-up. A missed session or a big meal doesn't need paying back; the next one just happens as planned.",
    re: /\b(?:make up for (?:it|that|those|this|the (?:missed|lost|skipped)|what you (?:missed|ate))|double up|doubling up|extra (?:cardio|sessions?|workouts?|training|reps|sets) (?:to|for|tomorrow|today)|burn(?:ing)? (?:it|that|those|them) off|burn off (?:the|those|that|what)|work (?:it|that|them) off|earn (?:your|the) (?:food|meals?|dinner|dessert|treats?)|punish\w*|penalt(?:y|ies)|skip (?:a |your |the )?(?:meal|dinner|lunch|breakfast)|cut (?:your )?(?:calories|carbs|food) (?:tomorrow|tonight|to)|compensat(?:e|ing|ion))\b/i,
  },
  {
    id: "streak",
    blocksAi: true,
    suggestion: "Don't talk about a lost streak. Welcome them back and celebrate the session they did.",
    re: /\b(?:broke|broken|lost|lose|losing|reset|ruined|breaking)\s+(?:(?:your|the|that|her|his|their|my|a)\s+)?streak\b|\bstreak\s+(?:is\s+)?(?:gone|broken|over|lost)\b/i,
  },
  {
    id: "food_moralising",
    blocksAi: false,
    suggestion: "Try neutral words for food, like \"a meal out\" or \"a bigger dinner\", rather than good, bad, clean or cheat.",
    re: /\b(?:cheat (?:meal|day|food)|been bad|bad food|good food|sinful|guilty pleasure|clean eating|junk food|binged)\b/i,
  },
];

const NORMAL = (text: string) => text.replace(/[‘’`´]/g, "'").slice(0, 8000);

/** Everything in the text that could land as pressure or shame. At most one issue per kind, in a fixed order. */
export function checkTone(text: string): ToneIssue[] {
  if (!text.trim()) return [];
  const t = NORMAL(text);
  const out: ToneIssue[] = [];
  for (const r of RULES) {
    const m = r.re.exec(t);
    if (m) out.push({ id: r.id, matched: m[0].toLowerCase().trim().slice(0, 40), suggestion: r.suggestion });
  }
  return out;
}

/** For the AI's own output: named rule violations (never the text) for the kinds an AI must never write. */
export function toneViolations(text: string): string[] {
  const blocking = new Set(RULES.filter((r) => r.blocksAi).map((r) => r.id));
  const found = new Set(checkTone(text).filter((i) => blocking.has(i.id)).map((i) => `tone_${i.id}`));
  // An AI never talks about streaks at all (the preamble says so); a coach is only nudged about broken or lost ones.
  if (/\bstreaks?\b/i.test(NORMAL(text))) found.add("tone_streak");
  return [...found];
}
