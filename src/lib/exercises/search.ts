import type { ExerciseType } from "@/lib/training/exercise-types";
import { builtInAliasesFor } from "./aliases";

/**
 * Exercise search that behaves like a gym person talks: "rdl" finds Romanian Deadlift, "lat pull down" finds Lat Pulldown,
 * "bench" finds Barbell Bench Press first, "dumbell curl" still finds Dumbbell Curl, "db press" finds the dumbbell presses.
 * Pure and quick (the whole library is searched in the browser, in a few milliseconds), and fully tested.
 */

export interface SearchableExercise {
  id: string;
  name: string;
  aliases?: string[];
  muscle_group: string;
  equipment: string;
  exercise_type?: ExerciseType;
  owner_coach_id?: string | null;
  /** 'builtin' ones are the curated core lifts and win ties against the big imported list. */
  source?: string;
  /** A common, hand-checked lift: ranks ahead of look-alikes. */
  popular?: boolean;
  archived?: boolean;
}

export type SearchScope = "all" | "recent" | "favourites" | "custom";

export interface SearchFilters {
  muscle?: string | null;
  equipment?: string | null;
  type?: ExerciseType | null;
  scope?: SearchScope;
}

export interface SearchContext {
  /** Most recently used first. */
  recent?: string[];
  favourites?: ReadonlySet<string>;
}

export interface SearchHit<T extends SearchableExercise = SearchableExercise> {
  exercise: T;
  score: number;
  /** Set when the name the person typed matched an alias, so the list can say "also known as rdl". */
  matchedAlias: string | null;
}

/** Common abbreviations a person types for a word in the name. */
const TOKEN_SYNONYMS: Record<string, string> = { db: "dumbbell", dbs: "dumbbell", bb: "barbell", kb: "kettlebell", bw: "bodyweight", ez: "ez", cg: "close grip", tricep: "triceps", bicep: "biceps", quad: "quads", dumbell: "dumbbell", dumbells: "dumbbell", barbel: "barbell" };

/** Lower case, accents off, punctuation to spaces, single spaces. */
export function normalise(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const compact = (s: string) => normalise(s).replace(/ /g, "");

const stem = (w: string) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);

function tokens(s: string): string[] {
  return normalise(s)
    .split(" ")
    .filter(Boolean)
    .flatMap((t) => (TOKEN_SYNONYMS[t] ? TOKEN_SYNONYMS[t].split(" ") : [t]))
    .map(stem);
}

/** Edit distance with swapped neighbouring letters counted as one edit ("benhc" is one away from "bench"). */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

interface Prepared {
  names: { text: string; compact: string; tokens: string[]; alias: string | null }[];
  facets: string[];
}

const prepCache = new WeakMap<object, Prepared>();
function prepare(e: SearchableExercise): Prepared {
  const hit = prepCache.get(e);
  if (hit) return hit;
  const make = (text: string, alias: string | null) => ({ text: normalise(text), compact: compact(text), tokens: tokens(text), alias });
  const out: Prepared = {
    names: [make(e.name, null), ...[...new Set([...(e.aliases ?? []), ...builtInAliasesFor(e.name)])].map((a) => make(a, a))],
    facets: [...tokens(e.muscle_group.replace(/_/g, " ")), ...tokens(e.equipment)],
  };
  prepCache.set(e, out);
  return out;
}

/** How well one name (or alias) matches the whole query. 0 = not at all. */
function scoreName(q: { text: string; compact: string; tokens: string[] }, n: Prepared["names"][number]): number {
  if (q.compact === n.compact) return 1000;
  if (n.compact.startsWith(q.compact) && q.compact.length >= 3) return 700 - Math.min(60, n.compact.length - q.compact.length);
  // Every typed word is a word of the name, or the start of one: "incline db press".
  const allWords = q.tokens.every((t) => n.tokens.some((w) => w === t || (t.length >= 2 && w.startsWith(t))));
  if (allWords) return 640 - Math.min(80, (n.tokens.length - q.tokens.length) * 12);
  if (q.compact.length >= 3 && n.compact.includes(q.compact)) return 420;
  // Words that are close but not equal: typos, and "pull down" against "pulldown".
  const fuzzy = q.tokens.every((t) => n.tokens.some((w) => (t.length >= 4 ? editDistance(t, w, t.length >= 7 ? 2 : 1) <= (t.length >= 7 ? 2 : 1) : w.startsWith(t))));
  if (fuzzy) return 260 - Math.min(60, (n.tokens.length - q.tokens.length) * 8);
  const fuzzyCompact = q.compact.length >= 5 && n.compact.length >= 5 && editDistance(q.compact, n.compact, 2) <= (q.compact.length >= 8 ? 2 : 1);
  return fuzzyCompact ? 240 : 0;
}

function passes(e: SearchableExercise, f: SearchFilters, ctx: SearchContext): boolean {
  if (e.archived) return false;
  if (f.muscle && e.muscle_group !== f.muscle) return false;
  if (f.equipment && e.equipment !== f.equipment) return false;
  if (f.type && e.exercise_type !== f.type) return false;
  if (f.scope === "custom" && !e.owner_coach_id) return false;
  if (f.scope === "favourites" && !ctx.favourites?.has(e.id)) return false;
  if (f.scope === "recent" && !(ctx.recent ?? []).includes(e.id)) return false;
  return true;
}

/**
 * The library, narrowed by the filters and ranked by the query. With no query it is the person's own list: recent first when
 * that is the tab, favourites first otherwise, then A to Z.
 */
export function searchExercises<T extends SearchableExercise>(list: T[], query: string, filters: SearchFilters = {}, ctx: SearchContext = {}, limit = 60): SearchHit<T>[] {
  const recentRank = new Map((ctx.recent ?? []).map((id, i) => [id, i]));
  const pool = list.filter((e) => passes(e, filters, ctx));
  const q = { text: normalise(query), compact: compact(query), tokens: tokens(query) };

  if (q.text === "") {
    return pool
      .map((exercise): SearchHit<T> => {
        const r = recentRank.get(exercise.id);
        const score = (filters.scope === "recent" ? 1000 - (r ?? 999) : 0) + (ctx.favourites?.has(exercise.id) ? 50 : 0) + (exercise.source === "builtin" ? 5 : 0) + (exercise.popular ? 25 : 0) + (r !== undefined ? 20 - Math.min(20, r) : 0);
        return { exercise, score, matchedAlias: null };
      })
      .sort((a, b) => b.score - a.score || a.exercise.name.localeCompare(b.exercise.name))
      .slice(0, limit);
  }

  const hits: SearchHit<T>[] = [];
  for (const exercise of pool) {
    const p = prepare(exercise);
    let best = 0;
    let alias: string | null = null;
    let byName = 0;
    for (const n of p.names) {
      // An alias is a deliberate name for this exact exercise, so an exact alias match (1000) beats a name that merely starts the same (under 700).
      const s = scoreName(q, n);
      if (n.alias === null) byName = s;
      if (s > best) {
        best = s;
        alias = n.alias;
      }
    }
    // Only say "also known as ..." when the alias is why it matched, not when the name matched about as well.
    if (best - byName < 100) alias = null;
    if (best === 0 && q.tokens.length > 0) {
      // Last resort: the words may be split between the name and the muscle or equipment ("chest dumbbell press").
      const name = p.names[0];
      const rest = q.tokens.filter((t) => !name.tokens.some((w) => w === t || w.startsWith(t)));
      if (rest.length < q.tokens.length && rest.every((t) => p.facets.some((f) => f === t || f.startsWith(t)))) best = 150;
    }
    if (best === 0) continue;
    const r = recentRank.get(exercise.id);
    if (ctx.favourites?.has(exercise.id)) best += 40;
    if (r !== undefined) best += Math.max(0, 30 - r);
    if (exercise.source === "builtin") best += 120;
    if (exercise.popular) best += 60;
    if (exercise.owner_coach_id) best += 10;
    hits.push({ exercise, score: best, matchedAlias: alias });
  }
  return hits.sort((a, b) => b.score - a.score || a.exercise.name.length - b.exercise.name.length || a.exercise.name.localeCompare(b.exercise.name)).slice(0, limit);
}
