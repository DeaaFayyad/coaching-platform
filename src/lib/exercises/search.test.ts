import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { builtInAliasesFor, BUILT_IN_ALIASES } from "./aliases";
import { editDistance, normalise, searchExercises, type SearchableExercise } from "./search";

const ex = (id: string, name: string, muscle: string, equipment: string, extra: Partial<SearchableExercise> = {}): SearchableExercise => ({ id, name, muscle_group: muscle, equipment, source: "builtin", exercise_type: "weight_reps", ...extra });
const imp = (id: string, name: string, muscle: string, equipment: string, extra: Partial<SearchableExercise> = {}) => ex(id, name, muscle, equipment, { source: "free-exercise-db", ...extra });

/** A slice of the real library: the curated core lifts, and the look-alikes the big imported list adds. */
const LIB: SearchableExercise[] = [
  ex("bench", "Barbell Bench Press", "chest", "barbell"),
  ex("dbbench", "Dumbbell Bench Press", "chest", "dumbbell"),
  ex("inclbench", "Incline Barbell Bench Press", "chest", "barbell"),
  ex("benchdip", "Bench Dip", "triceps", "bodyweight"),
  imp("bpp", "Bench Press - Powerlifting", "chest", "barbell"),
  imp("bpw", "Bench Press - With Bands", "chest", "barbell"),
  imp("bsq", "Bench Squat", "quads", "barbell"),
  ex("rdl", "Romanian Deadlift", "hamstrings", "barbell"),
  ex("dbrdl", "Dumbbell Romanian Deadlift", "hamstrings", "dumbbell"),
  ex("dl", "Conventional Deadlift", "back", "barbell"),
  imp("dlb", "Deadlift With Bands", "back", "barbell"),
  ex("latpd", "Lat Pulldown", "back", "cable"),
  imp("wgpd", "Wide-Grip Lat Pulldown", "back", "cable"),
  imp("lpd", "Underhand Cable Pulldowns", "back", "cable"),
  ex("squat", "Barbell Back Squat", "quads", "barbell"),
  ex("fsq", "Barbell Front Squat", "quads", "barbell"),
  imp("bsq2", "Bodyweight Squat", "quads", "bodyweight"),
  ex("dbcurl", "Dumbbell Curl", "biceps", "dumbbell"),
  ex("bbcurl", "Barbell Curl", "biceps", "barbell"),
  ex("hcurl", "Hammer Curl", "biceps", "dumbbell"),
  ex("idbc", "Incline Dumbbell Curl", "biceps", "dumbbell"),
  ex("dbpress", "Seated Dumbbell Shoulder Press", "shoulders", "dumbbell"),
  ex("ohp", "Barbell Overhead Press", "shoulders", "barbell"),
  ex("idbp", "Incline Dumbbell Press", "chest", "dumbbell"),
  ex("skull", "Skull Crusher", "triceps", "barbell"),
  ex("pushdown", "Triceps Pushdown", "triceps", "cable"),
  ex("pullup", "Pull-Up", "back", "bodyweight", { exercise_type: "bodyweight_reps" }),
  ex("chin", "Chin-Up", "back", "bodyweight", { exercise_type: "bodyweight_reps" }),
  ex("plank", "Plank", "core", "bodyweight", { exercise_type: "duration" }),
  ex("hip", "Barbell Hip Thrust", "glutes", "barbell"),
  ex("lunge", "Walking Lunge", "quads", "dumbbell"),
  ex("custom", "Coach Special Row", "back", "cable", { source: "coach", owner_coach_id: "coach-1" }),
  ex("old", "Archived Move", "chest", "barbell", { archived: true }),
];

const top = (q: string, n = 1, filters = {}, ctx = {}) => searchExercises(LIB, q, filters, ctx).slice(0, n).map((h) => h.exercise.id);

describe("names people actually type", () => {
  it("'RDL' finds Romanian Deadlift first (an alias)", () => {
    expect(top("RDL")).toEqual(["rdl"]);
    expect(top("rdl")[0]).toBe("rdl");
  });
  it("'bench' finds Barbell Bench Press first, ahead of every other bench", () => {
    expect(top("bench")).toEqual(["bench"]);
    expect(top("bench", 10)).toContain("bpp");
  });
  it("'lat pull down' (three words) finds Lat Pulldown first", () => {
    expect(top("lat pull down")).toEqual(["latpd"]);
    expect(top("pulldown", 3)).toEqual(expect.arrayContaining(["latpd"]));
  });
  it("'squat' means the back squat, 'front squat' the front squat", () => {
    expect(top("squat")).toEqual(["squat"]);
    expect(top("front squat")).toEqual(["fsq"]);
  });
  it("'deadlift' means the conventional deadlift", () => {
    expect(top("deadlift")).toEqual(["dl"]);
  });
  it("'OHP' and 'military press' find the overhead press", () => {
    expect(top("ohp")).toEqual(["ohp"]);
    expect(top("military press")).toEqual(["ohp"]);
  });
  it("'skullcrusher' and 'chin up' match despite spacing", () => {
    expect(top("skullcrusher")).toEqual(["skull"]);
    expect(top("chin up")).toEqual(["chin"]);
    expect(top("chinup")).toEqual(["chin"]);
    expect(top("pull up")).toEqual(["pullup"]);
  });
  it("abbreviations for equipment work as words: 'db curl' finds the dumbbell curl", () => {
    expect(top("db curl")).toEqual(["dbcurl"]);
    expect(top("bb curl")).toEqual(["bbcurl"]);
    expect(top("db press", 3)).toEqual(expect.arrayContaining(["dbpress", "idbp"]));
  });
  it("hip thrust and tricep (without the s) work", () => {
    expect(top("hip thrust")).toEqual(["hip"]);
    expect(top("tricep pushdown")).toEqual(["pushdown"]);
  });
});

describe("typos and plurals", () => {
  it("copes with a swapped or missing letter", () => {
    expect(top("benhc press")[0]).toBe("bench");
    expect(top("dumbell curl")).toEqual(["dbcurl"]);
    expect(top("romanain deadlift")[0]).toBe("rdl");
    expect(top("squats")).toEqual(["squat"]);
    expect(top("lunges")).toEqual(["lunge"]);
  });
  it("edit distance counts a swap as one", () => {
    expect(editDistance("bench", "benhc")).toBe(1);
    expect(editDistance("curl", "curl")).toBe(0);
    expect(editDistance("curl", "squat", 2)).toBeGreaterThan(2);
  });
  it("finds nothing for nonsense rather than something random", () => {
    expect(searchExercises(LIB, "zzzqqq xylophone", {}, {})).toEqual([]);
  });
});

describe("ranking", () => {
  it("puts an exact name above a partial one, and the curated lift above an imported look-alike", () => {
    expect(top("barbell bench press")).toEqual(["bench"]);
    const ids = searchExercises(LIB, "bench press").map((h) => h.exercise.id);
    expect(ids.indexOf("bench")).toBeLessThan(ids.indexOf("bpp"));
    expect(ids.indexOf("dbbench")).toBeLessThan(ids.indexOf("bpw"));
  });
  it("says when the match was an alias", () => {
    const hit = searchExercises(LIB, "rdl")[0];
    expect(hit.matchedAlias).toBe("rdl");
    expect(searchExercises(LIB, "romanian")[0].matchedAlias).toBeNull();
  });
  it("lets the muscle or equipment be part of the query", () => {
    const ids = searchExercises(LIB, "chest dumbbell press").map((h) => h.exercise.id);
    expect(ids.slice(0, 3)).toEqual(expect.arrayContaining(["dbbench", "idbp"]));
  });
  it("lifts favourites and recent exercises a little, never above a clearly better match", () => {
    const ctx = { favourites: new Set(["dbbench"]), recent: ["inclbench"] };
    expect(top("bench", 1, {}, ctx)).toEqual(["bench"]);
    const ids = searchExercises(LIB, "bench press", {}, ctx).map((h) => h.exercise.id);
    expect(ids.indexOf("dbbench")).toBeLessThan(ids.indexOf("bpp"));
  });
});

describe("popular lifts", () => {
  const lib = [imp("a", "Cable Chest Press", "chest", "cable"), imp("b", "Cable Chest Press Variation", "chest", "cable"), imp("c", "Chest Press Machine", "chest", "machine", { popular: true })];
  it("a popular exercise ranks above an imported look-alike with the same kind of match", () => {
    const ids = searchExercises(lib, "chest press").map((h) => h.exercise.id);
    expect(ids[0]).toBe("c");
  });
  it("with no query the popular ones come before the rest, still A to Z within each", () => {
    const names = searchExercises([imp("x", "Aardvark Row", "back", "cable"), imp("y", "Zottman Curl", "biceps", "dumbbell", { popular: true }), imp("z", "Bicep Curl", "biceps", "dumbbell", { popular: true })], "", { scope: "all" }, {}, 5).map((h) => h.exercise.name);
    expect(names.slice(0, 2)).toEqual(["Bicep Curl", "Zottman Curl"]);
  });
  it("never lifts it above a clearly better match", () => {
    const ids = searchExercises([imp("p", "Popular Fly", "chest", "cable", { popular: true }), imp("q", "Cable Fly", "chest", "cable")], "cable fly").map((h) => h.exercise.id);
    expect(ids[0]).toBe("q");
  });
});

describe("filters and tabs", () => {
  it("filters by muscle group and equipment, together with a query", () => {
    expect(searchExercises(LIB, "", { muscle: "biceps" }).map((h) => h.exercise.id).sort()).toEqual(["bbcurl", "dbcurl", "hcurl", "idbc"]);
    expect(searchExercises(LIB, "press", { muscle: "chest", equipment: "dumbbell" }).map((h) => h.exercise.id)).toEqual(expect.arrayContaining(["dbbench", "idbp"]));
    expect(searchExercises(LIB, "curl", { equipment: "barbell" }).map((h) => h.exercise.id)).toEqual(["bbcurl"]);
  });
  it("filters by exercise type", () => {
    expect(searchExercises(LIB, "", { type: "duration" }).map((h) => h.exercise.id)).toEqual(["plank"]);
  });
  it("'My custom' is the coach's own; archived exercises never appear", () => {
    expect(searchExercises(LIB, "", { scope: "custom" }).map((h) => h.exercise.id)).toEqual(["custom"]);
    expect(searchExercises(LIB, "archived").map((h) => h.exercise.id)).toEqual([]);
  });
  it("'Recent' is in the order last used; 'Favourites' only the starred", () => {
    const recent = searchExercises(LIB, "", { scope: "recent" }, { recent: ["squat", "bench", "plank"] }).map((h) => h.exercise.id);
    expect(recent).toEqual(["squat", "bench", "plank"]);
    expect(searchExercises(LIB, "", { scope: "favourites" }, { favourites: new Set(["hip", "lunge"]) }).map((h) => h.exercise.id).sort()).toEqual(["hip", "lunge"]);
    expect(searchExercises(LIB, "", { scope: "favourites" }, {})).toEqual([]);
  });
  it("with no query and no tab, favourites come first and the rest A to Z", () => {
    const all = searchExercises(LIB, "", {}, { favourites: new Set(["plank"]) }, 5).map((h) => h.exercise.name);
    expect(all[0]).toBe("Plank");
    expect([...all.slice(1)]).toEqual([...all.slice(1)].sort((a, b) => a.localeCompare(b)));
  });
  it("respects the limit", () => {
    expect(searchExercises(LIB, "", {}, {}, 4)).toHaveLength(4);
  });
});

describe("normalise and the alias list", () => {
  it("lower-cases, drops punctuation and accents", () => {
    expect(normalise("Farmer's  Carry!")).toBe("farmers carry");
    expect(normalise("Pull-Up")).toBe("pull up");
    expect(normalise("Café Curl")).toBe("cafe curl");
  });
  it("every alias key is a built-in-style name in lower case, with no empty or duplicate aliases", () => {
    for (const [name, aliases] of Object.entries(BUILT_IN_ALIASES)) {
      expect(name).toBe(name.toLowerCase());
      expect(aliases.length, name).toBeGreaterThan(0);
      expect(new Set(aliases.map((a) => a.toLowerCase())).size, name).toBe(aliases.length);
      for (const a of aliases) expect(a.trim(), name).toBe(a);
    }
    expect(builtInAliasesFor("  Romanian Deadlift ")).toContain("rdl");
    expect(builtInAliasesFor("Nothing Like This")).toEqual([]);
  });
  it("covers the shipped library: every aliased name is one of the 105 built-ins", () => {
    // Read from the migration so a typo in a key is caught here, not by a coach wondering why "rdl" does nothing.
    const sql = readFileSync("supabase/migrations/20261102000200_exercise_library.sql", "utf8");
    const names = new Set([...sql.matchAll(/\(null, '((?:[^']|'')+)', '/g)].map((m) => m[1].replace(/''/g, "'").toLowerCase()));
    expect(names.size).toBeGreaterThanOrEqual(100);
    const missing = Object.keys(BUILT_IN_ALIASES).filter((n) => !names.has(n));
    expect(missing).toEqual([]);
  });
});
