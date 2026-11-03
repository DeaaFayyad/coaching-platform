/**
 * Hand-checked corrections for the open dataset (yuhonas/free-exercise-db). The dataset's own primary muscle is used first; where it
 * is wrong for a common lift (a bench press filed under triceps), or the lift is one people reach for every week, it is listed here.
 * Everything listed is also flagged "popular", so common lifts rank first in search. About 185 lifts, each checked by hand against
 * the dataset (a test fails if a name here is not in it).
 *
 * The keys are the dataset's own names; the values are our broad muscle groups (the same ones programs and filters use).
 * Built-in exercises are not listed: they are curated by hand already and are all popular.
 */
export type CuratedGroup = "chest" | "back" | "shoulders" | "biceps" | "triceps" | "forearms" | "quads" | "hamstrings" | "glutes" | "calves" | "core" | "full_body";

export const CURATED: Record<string, CuratedGroup> = {
  "Bench Press - Powerlifting": "chest",
  "Bench Press with Chains": "chest",
  "Bench Press - With Bands": "chest",
  "Reverse Band Bench Press": "chest",
  "Barbell Guillotine Bench Press": "chest",
  "Decline Barbell Bench Press": "chest",
  "Decline Dumbbell Bench Press": "chest",
  "Dumbbell Bench Press with Neutral Grip": "chest",
  "Hammer Grip Incline DB Bench Press": "chest",
  "Machine Bench Press": "chest",
  "One Arm Dumbbell Bench Press": "chest",
  "Smith Machine Bench Press": "chest",
  "Smith Machine Incline Bench Press": "chest",
  "Wide-Grip Barbell Bench Press": "chest",
  "Wide-Grip Decline Barbell Bench Press": "chest",
  "Cable Chest Press": "chest",
  "Incline Cable Chest Press": "chest",
  "Standing Cable Chest Press": "chest",
  "Leverage Chest Press": "chest",
  "Leverage Incline Chest Press": "chest",
  "Leverage Decline Chest Press": "chest",
  "Decline Dumbbell Flyes": "chest",
  "Incline Dumbbell Flyes": "chest",
  "Flat Bench Cable Flyes": "chest",
  "Low Cable Crossover": "chest",
  "Single-Arm Cable Crossover": "chest",
  "Decline Push-Up": "chest",
  "Incline Push-Up": "chest",
  "Push-Up Wide": "chest",
  "Push-Ups With Feet Elevated": "chest",
  "Dips - Chest Version": "chest",
  "Band Assisted Pull-Up": "back",
  "Mixed Grip Chin": "back",
  "Wide-Grip Rear Pull-Up": "back",
  "V-Bar Pullup": "back",
  "Close-Grip Front Lat Pulldown": "back",
  "Full Range-Of-Motion Lat Pulldown": "back",
  "One Arm Lat Pulldown": "back",
  "V-Bar Pulldown": "back",
  "Wide-Grip Lat Pulldown": "back",
  "Underhand Cable Pulldowns": "back",
  "Rope Straight-Arm Pulldown": "back",
  "Bent Over Two-Dumbbell Row": "back",
  "Smith Machine Bent Over Row": "back",
  "Lying T-Bar Row": "back",
  "Seated One-arm Cable Pulley Rows": "back",
  "Dumbbell Incline Row": "back",
  "Reverse Grip Bent-Over Rows": "back",
  "Elevated Cable Rows": "back",
  "Kneeling High Pulley Row": "back",
  "Inverted Row with Straps": "back",
  "Suspended Row": "back",
  "Leverage High Row": "back",
  "Straight Bar Bench Mid Rows": "back",
  "Alternating Kettlebell Row": "back",
  "One-Arm Kettlebell Row": "back",
  "Two-Arm Kettlebell Row": "back",
  "Deficit Deadlift": "back",
  "Deadlift with Bands": "back",
  "Deadlift with Chains": "back",
  "Rickshaw Deadlift": "back",
  "Axle Deadlift": "back",
  "Barbell Shoulder Press": "shoulders",
  "Seated Barbell Military Press": "shoulders",
  "Cable Shoulder Press": "shoulders",
  "Smith Machine Overhead Shoulder Press": "shoulders",
  "Leverage Shoulder Press": "shoulders",
  "Kettlebell Arnold Press": "shoulders",
  "Dumbbell One-Arm Shoulder Press": "shoulders",
  "Front Dumbbell Raise": "shoulders",
  "Front Cable Raise": "shoulders",
  "Front Plate Raise": "shoulders",
  "Seated Side Lateral Raise": "shoulders",
  "Lateral Raise - With Bands": "shoulders",
  "Bent Over Dumbbell Rear Delt Raise With Head On Bench": "shoulders",
  "Cable Rear Delt Fly": "shoulders",
  "Seated Bent-Over Rear Delt Raise": "shoulders",
  "Upright Barbell Row": "shoulders",
  "Standing Dumbbell Upright Row": "shoulders",
  "Upright Cable Row": "shoulders",
  "Cable Shrugs": "shoulders",
  "Leverage Shrug": "shoulders",
  "EZ-Bar Curl": "biceps",
  "Close-Grip EZ Bar Curl": "biceps",
  "Close-Grip Standing Barbell Curl": "biceps",
  "Barbell Curls Lying Against An Incline": "biceps",
  "Concentration Curls": "biceps",
  "Preacher Curl": "biceps",
  "Machine Preacher Curls": "biceps",
  "Machine Bicep Curl": "biceps",
  "Cross Body Hammer Curl": "biceps",
  "Cable Hammer Curls - Rope Attachment": "biceps",
  "Standing Biceps Cable Curl": "biceps",
  "High Cable Curls": "biceps",
  "Overhead Cable Curl": "biceps",
  "Spider Curl": "biceps",
  "Seated Dumbbell Curl": "biceps",
  "Dumbbell Alternate Bicep Curl": "biceps",
  "Alternate Incline Dumbbell Curl": "biceps",
  "Incline Hammer Curls": "biceps",
  "Drag Curl": "biceps",
  "Lying Cable Curl": "biceps",
  "Triceps Pushdown": "triceps",
  "Triceps Pushdown - Rope Attachment": "triceps",
  "Triceps Pushdown - V-Bar Attachment": "triceps",
  "Reverse Grip Triceps Pushdown": "triceps",
  "Cable Rope Overhead Triceps Extension": "triceps",
  "Triceps Overhead Extension with Rope": "triceps",
  "Standing Overhead Barbell Triceps Extension": "triceps",
  "Lying Dumbbell Tricep Extension": "triceps",
  "Decline EZ Bar Triceps Extension": "triceps",
  "Lying Triceps Press": "triceps",
  "Tricep Dumbbell Kickback": "triceps",
  "Dips - Triceps Version": "triceps",
  "Machine Triceps Extension": "triceps",
  "Seated Triceps Press": "triceps",
  "Cable One Arm Tricep Extension": "triceps",
  "Dumbbell One-Arm Triceps Extension": "triceps",
  "Standing Dumbbell Triceps Extension": "triceps",
  "Smith Machine Close-Grip Bench Press": "triceps",
  "Reverse Triceps Bench Press": "triceps",
  "Push-Ups - Close Triceps Position": "triceps",
  "Close-Grip Push-Up off of a Dumbbell": "triceps",
  "Barbell Full Squat": "quads",
  "Barbell Hack Squat": "quads",
  "Box Squat": "quads",
  "Dumbbell Squat": "quads",
  "Zercher Squats": "quads",
  "Overhead Squat": "quads",
  "Split Squats": "quads",
  "Split Squat with Dumbbells": "quads",
  "Smith Single-Leg Split Squat": "quads",
  "Barbell Lunge": "quads",
  "Barbell Walking Lunge": "quads",
  "Dumbbell Lunges": "quads",
  "Dumbbell Rear Lunge": "quads",
  "Barbell Step Ups": "quads",
  "Narrow Stance Leg Press": "quads",
  "Smith Machine Leg Press": "quads",
  "Single-Leg Leg Extension": "quads",
  "Wide Stance Barbell Squat": "quads",
  "Weighted Squat": "quads",
  "Front Squat (Clean Grip)": "quads",
  "Standing Leg Curl": "hamstrings",
  "Ball Leg Curl": "hamstrings",
  "Stiff Leg Barbell Good Morning": "hamstrings",
  "Seated Good Mornings": "hamstrings",
  "Wide Stance Stiff Legs": "hamstrings",
  "Stiff-Legged Barbell Deadlift": "hamstrings",
  "Stiff-Legged Dumbbell Deadlift": "hamstrings",
  "Smith Machine Stiff-Legged Deadlift": "hamstrings",
  "Romanian Deadlift from Deficit": "hamstrings",
  "Barbell Glute Bridge": "glutes",
  "Single Leg Glute Bridge": "glutes",
  "Glute Kickback": "glutes",
  "One-Legged Cable Kickback": "glutes",
  "Cable Hip Adduction": "glutes",
  "Sumo Deadlift with Bands": "glutes",
  "Sumo Deadlift with Chains": "glutes",
  "Reverse Band Sumo Deadlift": "glutes",
  "Standing Barbell Calf Raise": "calves",
  "Standing Dumbbell Calf Raise": "calves",
  "Smith Machine Calf Raise": "calves",
  "Calf Press": "calves",
  "Calf Press On The Leg Press Machine": "calves",
  "Donkey Calf Raises": "calves",
  "Barbell Seated Calf Raise": "calves",
  "Dumbbell Seated One-Leg Calf Raise": "calves",
  "Rocking Standing Calf Raise": "calves",
  "Calf Raise On A Dumbbell": "calves",
  "Crunches": "core",
  "Decline Crunch": "core",
  "Reverse Crunch": "core",
  "Cable Reverse Crunch": "core",
  "Oblique Crunches": "core",
  "Flat Bench Lying Leg Raise": "core",
  "Mountain Climbers": "core",
  "Ab Crunch Machine": "core",
  "Weighted Crunches": "core",
  "Cable Seated Crunch": "core",
  "Exercise Ball Crunch": "core",
  "Jackknife Sit-Up": "core",
  "Decline Oblique Crunch": "core",
  "Cable Russian Twists": "core",
  "Tuck Crunch": "core",
};

/** A safety net for a whole family: a bench press is a chest exercise unless it is a close-grip or triceps variation. */
const BENCH = /\bbench press\b/i;
const BENCH_NOT_CHEST = /close[- ]grip|triceps|\bjm\b|\bjm press\b/i;

/** Our broad muscle group for a dataset exercise: the curated one, then the family rule, then the dataset's own. */
export function curatedGroup(name: string, datasetGroup: string): string {
  const listed = CURATED[name];
  if (listed) return listed;
  if (BENCH.test(name) && !BENCH_NOT_CHEST.test(name)) return "chest";
  return datasetGroup;
}

export const isCurated = (name: string): boolean => name in CURATED;

// --- names -----------------------------------------------------------------------------------------------------

const SMALL = new Set(["and", "or", "to", "on", "in", "of", "the", "a", "an", "with", "for", "from", "at", "by", "off", "vs"]);

/**
 * "bench press - with bands" -> "Bench Press - With Bands"; small joining words stay lower case inside a name but not after a dash or
 * colon, acronyms stay as they are, and hyphenated or slashed parts each get a capital ("Adductor/Groin", "Close-Grip").
 */
export function titleCase(s: string): string {
  let afterBreak = true;
  return s
    .split(" ")
    .map((word) => {
      if (word === "") return word;
      if (word === "-" || word === "–") {
        afterBreak = true;
        return word;
      }
      const bare = word.replace(/^[("'“]+|[)"'”,.:;]+$/g, "");
      const out = !afterBreak && SMALL.has(bare.toLowerCase()) ? word.toLowerCase() : word.replace(/(?<![0-9A-Za-z'])[A-Za-z][A-Za-z']*/g, (w) => (/^[A-Z0-9]{2,}$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()));
      afterBreak = word.endsWith(":");
      return out;
    })
    .join(" ");
}

/** The implement words a name can already carry; if it has one, no prefix is added. */
const HAS_IMPLEMENT = /\b(barbell|dumbbell|cable|kettlebell|ez|e-z|bar|smith|machine|lever|leverage|rope|trx|sled|medicine|ball|bosu|axle|trap bar|hex|rickshaw|landmine|bodyweight|plate|suspended|ring|rings)\b/i;
const PREFIX: Record<string, string> = { barbell: "Barbell", dumbbell: "Dumbbell", cable: "Cable", kettlebells: "Kettlebell", "e-z curl bar": "EZ-Bar" };

/**
 * One consistent way to name a lift: Title Case, "DB" and "BB" spelled out, and the implement first ("Barbell Bench Press - Powerlifting"
 * rather than "Bench Press - Powerlifting") when the dataset says which one it is and the name does not.
 */
export function normaliseName(name: string, datasetEquipment: string | null): string {
  let n = name.replace(/\s+/g, " ").trim().replace(/\bDB\b/g, "Dumbbell").replace(/\bBB\b/g, "Barbell");
  n = titleCase(n);
  const prefix = PREFIX[(datasetEquipment ?? "").toLowerCase()];
  if (prefix && !HAS_IMPLEMENT.test(n)) n = `${prefix} ${n}`;
  return n.slice(0, 80);
}
