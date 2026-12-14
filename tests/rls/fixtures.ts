import type { PGlite } from "@electric-sql/pglite";
import type { Actor } from "./harness";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/**
 * Cast of characters. Coach A has two linked clients (A1, A2) and one invited-but-not-joined client (A3).
 * Coach B has one linked client (B1). `stranger` has an auth login but no profile (e.g. someone who
 * called the Supabase sign-up API directly): they must be able to see and do nothing.
 */
export const F = {
  // auth user / profile ids
  coachA: id(1),
  coachB: id(2),
  a1: id(11),
  a2: id(12),
  b1: id(21),
  stranger: id(99),
  // clients table ids
  clientA1: id(101),
  clientA2: id(102),
  clientA3: id(103),
  clientB1: id(201),
  // invites
  inviteA3: id(301),
  inviteB1: id(302),
  // exercises
  exGlobal: id(401),
  exA: id(402),
  exB: id(403),
  // programs: templates (no client) and per-client copies
  templateA: id(501),
  programA1: id(502),
  programB1: id(503),
  templateB: id(504),
  // program tree
  weekTemplateA: id(511),
  weekA1: id(512),
  weekB1: id(513),
  dayTemplateA: id(521),
  dayA1: id(522),
  dayB1: id(523),
  peTemplateA: id(531),
  peA1: id(532),
  peB1: id(533),
  // workout logging
  sessA1: id(601),
  sessA2: id(602),
  sessB1: id(603),
  setA1: id(611),
  setA2: id(612),
  setB1: id(613),
  prA1: id(621),
  prA2: id(622),
  prB1: id(623),
  // nutrition
  foodA: id(701), // made by coach A
  foodA1: id(702), // made by client A1, not yet verified
  foodA1v: id(703), // made by client A1, verified by coach A (shared)
  foodB: id(704),
  recipeA: id(711),
  recipeB: id(712),
  planTemplateA: id(721),
  planA1: id(722),
  planB1: id(723),
  planDayTemplateA: id(731),
  planDayA1: id(732),
  planDayB1: id(733),
  targetA1: id(741),
  targetA2: id(742),
  targetB1: id(743),
  logA1: id(751),
  logA2: id(752),
  logB1: id(753),
  entryA1: id(761),
  entryA2: id(762),
  entryB1: id(763),
  favA1: id(771),
  favA2: id(772),
  favB1: id(773),
  mealA1: id(781),
  mealA2: id(782),
  mealB1: id(783),
  // progress and habits
  metricA1: id(791),
  metricA2: id(792),
  metricB1: id(793),
  photoA1: id(801),
  photoA2: id(802),
  photoB1: id(803),
  habitA1: id(811),
  habitA2: id(812),
  habitB1: id(813),
  habitLogA1: id(821),
  habitLogA2: id(822),
  habitLogB1: id(823),
  // check-ins, safety flags, messaging, notifications, risk, jobs
  formA: id(901),
  formB: id(902),
  schedA1: id(911),
  schedB1: id(912),
  schedA2: id(913),
  ciA1p: id(921), // A1, pending
  ciA1s: id(922), // A1, submitted (new)
  ciA2s: id(923),
  ciB1s: id(924),
  ciB1p: id(925),
  ansA1: id(931),
  ansA2: id(932),
  ansB1: id(933),
  ansA1p: id(934), // answer on A1's pending check-in
  flagA1: id(941),
  flagA2: id(942),
  flagB1: id(943),
  thrA1: id(951),
  thrA2: id(952),
  thrB1: id(953),
  msgA1c: id(961), // A1 -> coach A
  msgA1k: id(962), // coach A -> A1
  msgA2: id(963),
  msgB1: id(964),
  notifCoachA: id(971),
  notifA1: id(972),
  notifB1: id(973),
  riskA1: id(981),
  riskA2: id(982),
  riskB1: id(983),
  jobRun: id(991),
  // AI
  insA1: id(1001),
  insA2: id(1002),
  insB1: id(1003),
  insAsk: id(1004), // coach-level (no client)
  usageA: id(1011),
  usageB: id(1012),
  digA1: id(1021), // approved
  digA1d: id(1022), // draft, an earlier week
  digA2: id(1023), // draft
  digB1: id(1024), // approved
  // Progress hub and honest check-ins
  milA1: id(1031),
  milB1: id(1032),
  noteA1: id(1041),
  noteB1: id(1042),
  qlA1: id(1051), // A1, shared with coach, old enough to be released (A1 has a check-in due today)
  qlA1p: id(1052), // A1, "Just for me"
  qlA2: id(1053), // A2, shared with coach but still SEALED (A2's only check-in was due a week ago)
  qlB1: id(1054),
  jrA1: id(1061), // released
  jrA1p: id(1062), // "Just for me"
  jrA2: id(1063), // sealed
  jrB1: id(1064),
  recapA1r: id(1071), // released
  recapA1d: id(1072), // draft
  recapB1: id(1073), // released
  shareA1: id(1081),
  evA1: id(1091),
  evB1: id(1092),
  exReqA: id(1101),
  exReqB: id(1102),
  mediaA1: id(1111),
  mediaA1p: id(1112),
  mediaA2: id(1113),
  mediaB1: id(1114),
  commentA1: id(1121),
  // coach requests
  tplA: id(1131),
  tplB: id(1132),
  reqA1: id(1141),
  reqA1s: id(1142),
  reqA2: id(1143),
  reqB1: id(1144),
  reqA1c: id(1145),
  subA1: id(1151),
  subA1p: id(1152),
  subA2: id(1153),
  subB1: id(1154),
  rqEvA1: id(1161),
  rqEvA2: id(1162),
  rqEvB1: id(1163),
  // part 6 extras
  reactA1: id(1171),
  reactA2: id(1172),
  reactB1: id(1173),
  scmA1: id(1174),
  scmA2: id(1175),
  scmB1: id(1176),
  subA1v: id(1155),
  reqA1v: id(1146),
  rsnA1: id(1181),
  rsnA2: id(1182),
  rsnB1: id(1183),
  rdA1: id(1184),
  rdA2: id(1185),
  rdB1: id(1186),
  // video check-ins: a published review, a coach draft, a client's sent and unsent replies, other clients' reviews, a deleted one
  videoA1: id(1201),
  videoA1d: id(1202),
  videoA1r: id(1203),
  videoA1rd: id(1204),
  videoA2: id(1205),
  videoB1: id(1206),
  videoA1x: id(1207),
  chapterA1: id(1211), // the coach's own marker
  chapterA1ai: id(1212), // an AI suggestion nobody approved
  chapterB1: id(1213),
  vcommentA1: id(1221),
  vcommentB1: id(1222),
  vcostA: id(1231),
  vcostB: id(1232),
} as const;

/** What a form looks like once frozen into a check-in. */
const SNAPSHOT = JSON.stringify({
  name: "Weekly check-in",
  questions: [
    { id: "q_weight", type: "number", label: "Weight (kg)", required: false, config: { linked_metric: "weight_kg" } },
    { id: "q_energy", type: "scale", label: "Energy", required: true, config: { min: 1, max: 10 } },
    { id: "q_notes", type: "text", label: "Anything else?", required: false, config: {} },
  ],
});

export type ActorKey = "coachA" | "coachB" | "a1" | "a2" | "b1" | "stranger" | "anon";

export function actorFor(key: ActorKey): Actor {
  return key === "anon" ? { kind: "anon" } : { kind: "authenticated", userId: F[key] };
}

/** Inserts the cast as the superuser (RLS bypassed). Extended as each phase adds tables. */
export async function seedFixtures(db: PGlite): Promise<void> {
  await db.exec(`
    insert into auth.users (id, email) values
      ('${F.coachA}', 'coach.a@test.local'), ('${F.coachB}', 'coach.b@test.local'),
      ('${F.a1}', 'a1@test.local'), ('${F.a2}', 'a2@test.local'), ('${F.b1}', 'b1@test.local'),
      ('${F.stranger}', 'stranger@test.local');

    insert into public.profiles (id, role, full_name, email, consented_at, privacy_notice_version) values
      ('${F.coachA}', 'coach', 'Coach A', 'coach.a@test.local', null, null),
      ('${F.coachB}', 'coach', 'Coach B', 'coach.b@test.local', null, null),
      ('${F.a1}', 'client', 'Client A1', 'a1@test.local', now(), '2026-11'),
      ('${F.a2}', 'client', 'Client A2', 'a2@test.local', now(), '2026-11'),
      ('${F.b1}', 'client', 'Client B1', 'b1@test.local', now(), '2026-11');

    insert into public.coaches (id, business_name) values
      ('${F.coachA}', 'Coach A Training'), ('${F.coachB}', 'Coach B Training');

    insert into public.clients (id, coach_id, profile_id, full_name, email) values
      ('${F.clientA1}', '${F.coachA}', '${F.a1}', 'Client A1', 'a1@test.local'),
      ('${F.clientA2}', '${F.coachA}', '${F.a2}', 'Client A2', 'a2@test.local'),
      ('${F.clientA3}', '${F.coachA}', null, 'Client A3', 'a3@test.local'),
      ('${F.clientB1}', '${F.coachB}', '${F.b1}', 'Client B1', 'b1@test.local');

    update public.client_private set notes = 'private note about A1', tags = '{"new"}' where client_id = '${F.clientA1}';

    insert into public.invites (id, client_id, coach_id, email, token_hash, expires_at, accepted_at) values
      ('${F.inviteA3}', '${F.clientA3}', '${F.coachA}', 'a3@test.local', 'hash-a3', now() + interval '14 days', null),
      ('${F.inviteB1}', '${F.clientB1}', '${F.coachB}', 'b1@test.local', 'hash-b1', now() + interval '14 days', now());
  `);
  await seedTraining(db);
  await seedNutritionAndProgress(db);
  await seedCheckinsAndMessaging(db);
  await seedAi(db);
  await seedVideo(db);
}


/** Phase 2: exercises, programs (templates + per-client copies), a workout session per client, sets and PRs. */
async function seedTraining(db: PGlite): Promise<void> {
  await db.exec(`
    insert into public.exercises (id, owner_coach_id, name, muscle_group, equipment) values
      ('${F.exGlobal}', null, 'Test Global Move', 'chest', 'barbell'),
      ('${F.exA}', '${F.coachA}', 'Coach A Custom Move', 'back', 'cable'),
      ('${F.exB}', '${F.coachB}', 'Coach B Custom Move', 'back', 'cable');

    insert into public.programs (id, coach_id, client_id, is_template, name, start_date, status) values
      ('${F.templateA}', '${F.coachA}', null, true, 'Template A', null, 'active'),
      ('${F.programA1}', '${F.coachA}', '${F.clientA1}', false, 'Program for A1', current_date, 'active'),
      ('${F.programB1}', '${F.coachB}', '${F.clientB1}', false, 'Program for B1', current_date, 'active'),
      ('${F.templateB}', '${F.coachB}', null, true, 'Template B', null, 'active');

    insert into public.program_weeks (id, program_id, position, name) values
      ('${F.weekTemplateA}', '${F.templateA}', 0, 'Week 1'),
      ('${F.weekA1}', '${F.programA1}', 0, 'Week 1'),
      ('${F.weekB1}', '${F.programB1}', 0, 'Week 1');

    insert into public.program_days (id, program_id, week_id, position, name) values
      ('${F.dayTemplateA}', '${F.templateA}', '${F.weekTemplateA}', 0, 'Upper'),
      ('${F.dayA1}', '${F.programA1}', '${F.weekA1}', 0, 'Upper'),
      ('${F.dayB1}', '${F.programB1}', '${F.weekB1}', 0, 'Upper');

    insert into public.program_exercises (id, program_id, day_id, position, exercise_id, sets, reps) values
      ('${F.peTemplateA}', '${F.templateA}', '${F.dayTemplateA}', 0, '${F.exGlobal}', 3, '8-10'),
      ('${F.peA1}', '${F.programA1}', '${F.dayA1}', 0, '${F.exGlobal}', 3, '8-10'),
      ('${F.peB1}', '${F.programB1}', '${F.dayB1}', 0, '${F.exGlobal}', 3, '8-10');

    insert into public.workout_sessions (id, client_id, program_id, program_day_id, title, performed_on, completed_at) values
      ('${F.sessA1}', '${F.clientA1}', '${F.programA1}', '${F.dayA1}', 'Upper', current_date, now()),
      ('${F.sessA2}', '${F.clientA2}', null, null, 'Workout', current_date, now()),
      ('${F.sessB1}', '${F.clientB1}', '${F.programB1}', '${F.dayB1}', 'Upper', current_date, now());

    insert into public.workout_sets (id, session_id, client_id, exercise_id, position, set_number, reps, weight_kg) values
      ('${F.setA1}', '${F.sessA1}', '${F.clientA1}', '${F.exGlobal}', 0, 1, 8, 60),
      ('${F.setA2}', '${F.sessA2}', '${F.clientA2}', '${F.exGlobal}', 0, 1, 8, 50),
      ('${F.setB1}', '${F.sessB1}', '${F.clientB1}', '${F.exGlobal}', 0, 1, 8, 70);

    insert into public.personal_records (id, client_id, session_id, exercise_id, type, value, is_baseline, achieved_on) values
      ('${F.prA1}', '${F.clientA1}', '${F.sessA1}', '${F.exGlobal}', 'max_weight', 60, true, current_date),
      ('${F.prA2}', '${F.clientA2}', '${F.sessA2}', '${F.exGlobal}', 'max_weight', 50, true, current_date),
      ('${F.prB1}', '${F.clientB1}', '${F.sessB1}', '${F.exGlobal}', 'max_weight', 70, true, current_date);
  `);
}


/** Phase 3: foods, recipes, meal plans, targets, diary, favourites, progress, photos (+ storage objects), habits. */
async function seedNutritionAndProgress(db: PGlite): Promise<void> {
  const item = '[{"id":"i1","name":"Chicken","quantity":150,"unit":"g","kcal":248,"protein_g":46.5,"carbs_g":0,"fat_g":5.4}]';
  await db.exec(`
    insert into public.foods (id, owner_coach_id, created_by, name, kcal, protein_g, verified) values
      ('${F.foodA}', '${F.coachA}', '${F.coachA}', 'Coach A Oats', 380, 13, false),
      ('${F.foodA1}', '${F.coachA}', '${F.a1}', 'A1 Home Shake', 250, 30, false),
      ('${F.foodA1v}', '${F.coachA}', '${F.a1}', 'A1 Verified Wrap', 420, 28, true),
      ('${F.foodB}', '${F.coachB}', '${F.coachB}', 'Coach B Bar', 200, 20, false);

    insert into public.recipes (id, coach_id, name, servings, items) values
      ('${F.recipeA}', '${F.coachA}', 'Recipe A', 2, '${item}'),
      ('${F.recipeB}', '${F.coachB}', 'Recipe B', 2, '${item}');

    insert into public.meal_plans (id, coach_id, client_id, is_template, name) values
      ('${F.planTemplateA}', '${F.coachA}', null, true, 'Plan template A'),
      ('${F.planA1}', '${F.coachA}', '${F.clientA1}', false, 'Plan for A1'),
      ('${F.planB1}', '${F.coachB}', '${F.clientB1}', false, 'Plan for B1');
    insert into public.meal_plan_days (id, plan_id, position, name, day_type, meals) values
      ('${F.planDayTemplateA}', '${F.planTemplateA}', 0, 'Training day', 'training', '[{"id":"m1","name":"Breakfast","items":${item}}]'),
      ('${F.planDayA1}', '${F.planA1}', 0, 'Training day', 'training', '[{"id":"m1","name":"Breakfast","items":${item}}]'),
      ('${F.planDayB1}', '${F.planB1}', 0, 'Training day', 'training', '[]');

    insert into public.nutrition_targets (id, client_id, day_type, kcal, protein_g, carbs_g, fat_g, effective_from) values
      ('${F.targetA1}', '${F.clientA1}', 'training', 2600, 180, 300, 70, '2026-10-01'),
      ('${F.targetA2}', '${F.clientA2}', 'training', 2200, 150, 250, 65, '2026-10-01'),
      ('${F.targetB1}', '${F.clientB1}', 'training', 2800, 200, 320, 80, '2026-10-01');

    insert into public.daily_logs (id, client_id, log_date, water_ml) values
      ('${F.logA1}', '${F.clientA1}', '2026-11-01', 1500),
      ('${F.logA2}', '${F.clientA2}', '2026-11-01', 1000),
      ('${F.logB1}', '${F.clientB1}', '2026-11-01', 2000);

    insert into public.food_log_entries (id, client_id, log_date, meal, provider, provider_food_id, name, quantity, unit, kcal, protein_g, carbs_g, fat_g) values
      ('${F.entryA1}', '${F.clientA1}', '2026-11-01', 'breakfast', 'placeholder', 'rolled-oats', 'Rolled oats', 80, 'g', 303, 10.4, 48, 5.6),
      ('${F.entryA2}', '${F.clientA2}', '2026-11-01', 'lunch', 'placeholder', 'chicken-breast', 'Chicken breast', 150, 'g', 248, 46.5, 0, 5.4),
      ('${F.entryB1}', '${F.clientB1}', '2026-11-01', 'dinner', 'placeholder', 'salmon', 'Salmon', 160, 'g', 330, 35, 0, 19);

    insert into public.favourite_foods (id, client_id, provider, provider_food_id, name, quantity, unit) values
      ('${F.favA1}', '${F.clientA1}', 'placeholder', 'banana', 'Banana', 1, 'piece'),
      ('${F.favA2}', '${F.clientA2}', 'placeholder', 'banana', 'Banana', 1, 'piece'),
      ('${F.favB1}', '${F.clientB1}', 'placeholder', 'banana', 'Banana', 1, 'piece');

    insert into public.saved_meals (id, client_id, name, items) values
      ('${F.mealA1}', '${F.clientA1}', 'Usual brekkie', '${item}'),
      ('${F.mealA2}', '${F.clientA2}', 'Usual brekkie', '${item}'),
      ('${F.mealB1}', '${F.clientB1}', 'Usual brekkie', '${item}');

    insert into public.body_metrics (id, client_id, measured_on, weight_kg) values
      ('${F.metricA1}', '${F.clientA1}', '2026-11-01', 82.4),
      ('${F.metricA2}', '${F.clientA2}', '2026-11-01', 64.0),
      ('${F.metricB1}', '${F.clientB1}', '2026-11-01', 91.2);

    insert into public.progress_photos (id, client_id, taken_on, pose, storage_path) values
      ('${F.photoA1}', '${F.clientA1}', '2026-11-01', 'front', '${F.clientA1}/p1.jpg'),
      ('${F.photoA2}', '${F.clientA2}', '2026-11-01', 'front', '${F.clientA2}/p1.jpg'),
      ('${F.photoB1}', '${F.clientB1}', '2026-11-01', 'front', '${F.clientB1}/p1.jpg');
    insert into storage.objects (bucket_id, name) values
      ('progress-photos', '${F.clientA1}/p1.jpg'),
      ('progress-photos', '${F.clientA2}/p1.jpg'),
      ('progress-photos', '${F.clientB1}/p1.jpg');

    insert into public.habits (id, client_id, name, kind, target, unit) values
      ('${F.habitA1}', '${F.clientA1}', 'Steps', 'steps', 10000, 'steps'),
      ('${F.habitA2}', '${F.clientA2}', 'Steps', 'steps', 10000, 'steps'),
      ('${F.habitB1}', '${F.clientB1}', 'Steps', 'steps', 10000, 'steps');
    insert into public.habit_logs (id, habit_id, client_id, log_date, value) values
      ('${F.habitLogA1}', '${F.habitA1}', '${F.clientA1}', '2026-11-01', 9000),
      ('${F.habitLogA2}', '${F.habitA2}', '${F.clientA2}', '2026-11-01', 7000),
      ('${F.habitLogB1}', '${F.habitB1}', '${F.clientB1}', '2026-11-01', 12000);
  `);
}


/** Phase 4: forms, schedules, check-ins (+ answers), safety flags, threads/messages, notifications, risk, job log. */
async function seedCheckinsAndMessaging(db: PGlite): Promise<void> {
  await db.exec(`
    insert into public.check_in_forms (id, coach_id, name, questions, is_default) values
      ('${F.formA}', '${F.coachA}', 'Weekly', '[]', true),
      ('${F.formB}', '${F.coachB}', 'Weekly', '[]', true);

    insert into public.check_in_schedules (id, client_id, form_id, weekday) values
      ('${F.schedA1}', '${F.clientA1}', '${F.formA}', 0),
      ('${F.schedA2}', '${F.clientA2}', '${F.formA}', 2),
      ('${F.schedB1}', '${F.clientB1}', '${F.formB}', 0);

    insert into public.check_ins (id, client_id, coach_id, form_id, due_on, state, review_status, form_snapshot, submitted_at) values
      ('${F.ciA1p}', '${F.clientA1}', '${F.coachA}', '${F.formA}', current_date, 'pending', null, '${SNAPSHOT}', null),
      ('${F.ciA1s}', '${F.clientA1}', '${F.coachA}', '${F.formA}', current_date - 7, 'submitted', 'new', '${SNAPSHOT}', now()),
      ('${F.ciA2s}', '${F.clientA2}', '${F.coachA}', '${F.formA}', current_date - 7, 'submitted', 'new', '${SNAPSHOT}', now()),
      ('${F.ciB1s}', '${F.clientB1}', '${F.coachB}', '${F.formB}', current_date - 7, 'submitted', 'new', '${SNAPSHOT}', now()),
      ('${F.ciB1p}', '${F.clientB1}', '${F.coachB}', '${F.formB}', current_date, 'pending', null, '${SNAPSHOT}', null);

    insert into public.check_in_notes (check_in_id, client_id, coach_id, notes) values
      ('${F.ciA1s}', '${F.clientA1}', '${F.coachA}', 'PRIVATE: coach note about A1'),
      ('${F.ciA2s}', '${F.clientA2}', '${F.coachA}', 'PRIVATE: coach note about A2'),
      ('${F.ciB1s}', '${F.clientB1}', '${F.coachB}', 'PRIVATE: coach note about B1');

    insert into public.check_in_answers (id, check_in_id, client_id, question_id, question_label, question_type, value_number, value_text) values
      ('${F.ansA1}', '${F.ciA1s}', '${F.clientA1}', 'q_energy', 'Energy', 'scale', 6, null),
      ('${F.ansA2}', '${F.ciA2s}', '${F.clientA2}', 'q_energy', 'Energy', 'scale', 8, null),
      ('${F.ansB1}', '${F.ciB1s}', '${F.clientB1}', 'q_energy', 'Energy', 'scale', 5, null),
      ('${F.ansA1p}', '${F.ciA1p}', '${F.clientA1}', 'q_notes', 'Anything else?', 'text', null, 'draft answer');

    insert into public.attention_flags (id, coach_id, client_id, source_type, source_id, category, matched) values
      ('${F.flagA1}', '${F.coachA}', '${F.clientA1}', 'check_in', '${F.ciA1s}', 'injury', 'sore knee'),
      ('${F.flagA2}', '${F.coachA}', '${F.clientA2}', 'check_in', '${F.ciA2s}', 'injury', 'sore knee'),
      ('${F.flagB1}', '${F.coachB}', '${F.clientB1}', 'check_in', '${F.ciB1s}', 'injury', 'sore knee');

    insert into public.threads (id, coach_id, client_id) values
      ('${F.thrA1}', '${F.coachA}', '${F.clientA1}'),
      ('${F.thrA2}', '${F.coachA}', '${F.clientA2}'),
      ('${F.thrB1}', '${F.coachB}', '${F.clientB1}');

    insert into public.messages (id, thread_id, client_id, sender_id, sender_role, body) values
      ('${F.msgA1c}', '${F.thrA1}', '${F.clientA1}', '${F.a1}', 'client', 'Hi coach, quick question'),
      ('${F.msgA1k}', '${F.thrA1}', '${F.clientA1}', '${F.coachA}', 'coach', 'Hey! Go for it'),
      ('${F.msgA2}', '${F.thrA2}', '${F.clientA2}', '${F.a2}', 'client', 'Can I swap Friday?'),
      ('${F.msgB1}', '${F.thrB1}', '${F.clientB1}', '${F.b1}', 'client', 'Hello');

    insert into public.notifications (id, recipient_id, type, title, body, link) values
      ('${F.notifCoachA}', '${F.coachA}', 'check_in_submitted', 'New check-in', 'A client sent a check-in', '/coach/inbox'),
      ('${F.notifA1}', '${F.a1}', 'new_message', 'New message', '', '/client/chat'),
      ('${F.notifB1}', '${F.b1}', 'new_message', 'New message', '', '/client/chat');

    insert into public.risk_scores (id, client_id, coach_id, scored_on, score, level, signals, reason, config_version) values
      ('${F.riskA1}', '${F.clientA1}', '${F.coachA}', current_date, 20, 'low', '[]', '', 'test'),
      ('${F.riskA2}', '${F.clientA2}', '${F.coachA}', current_date, 60, 'high', '[]', 'Missed two check-ins', 'test'),
      ('${F.riskB1}', '${F.clientB1}', '${F.coachB}', current_date, 10, 'low', '[]', '', 'test');

    insert into public.job_runs (id, job, status) values ('${F.jobRun}', 'daily', 'ok');

    insert into storage.objects (bucket_id, name) values
      ('message-attachments', '${F.clientA1}/m1.jpg'),
      ('message-attachments', '${F.clientA2}/m1.jpg'),
      ('message-attachments', '${F.clientB1}/m1.jpg');
  `);
}


/** Phase 5: coach AI settings, insights, usage log and weekly digests. */
async function seedAi(db: PGlite): Promise<void> {
  const h = (c: string) => c.repeat(64);
  await db.exec(`
    insert into public.coach_settings (coach_id, ai_enabled, ai_disclosed_at) values
      ('${F.coachA}', false, null),
      ('${F.coachB}', true, now());

    insert into public.ai_insights (id, coach_id, client_id, kind, subject_key, input_hash, model, prompt_version, content) values
      ('${F.insA1}', '${F.coachA}', '${F.clientA1}', 'checkin_brief', 'check_in:${F.ciA1s}', '${h("a")}', 'test-model', 'brief@1', '{"headline":"Steady week"}'),
      ('${F.insA2}', '${F.coachA}', '${F.clientA2}', 'checkin_brief', 'check_in:${F.ciA2s}', '${h("b")}', 'test-model', 'brief@1', '{"headline":"Good week"}'),
      ('${F.insB1}', '${F.coachB}', '${F.clientB1}', 'checkin_brief', 'check_in:${F.ciB1s}', '${h("c")}', 'test-model', 'brief@1', '{"headline":"Fine"}'),
      ('${F.insAsk}', '${F.coachA}', null, 'ask_answer', 'ask:one', '${h("d")}', 'test-model', 'ask@1', '{"question":"Who is quiet?","answer":"Nobody"}');

    insert into public.ai_usage (id, coach_id, client_id, feature, model, input_tokens, output_tokens, outcome) values
      ('${F.usageA}', '${F.coachA}', '${F.clientA1}', 'checkin_brief', 'test-model', 1200, 300, 'ok'),
      ('${F.usageB}', '${F.coachB}', '${F.clientB1}', 'checkin_brief', 'test-model', 900, 200, 'ok');

    insert into public.weekly_digests (id, coach_id, client_id, week_start, status, headline, stats, approved_at, approved_by) values
      ('${F.digA1}', '${F.coachA}', '${F.clientA1}', '2026-10-26', 'approved', 'A solid week', '{"sessions":3}', now(), '${F.coachA}'),
      ('${F.digA1d}', '${F.coachA}', '${F.clientA1}', '2026-10-19', 'draft', 'Draft headline', '{"sessions":2}', null, null),
      ('${F.digA2}', '${F.coachA}', '${F.clientA2}', '2026-10-26', 'draft', 'Another draft', '{"sessions":1}', null, null),
      ('${F.digB1}', '${F.coachB}', '${F.clientB1}', '2026-10-26', 'approved', 'Great work', '{"sessions":4}', now(), '${F.coachB}');

    insert into public.hub_preferences (client_id, main_goal, headline_metrics) values
      ('${F.clientA1}', 'Squat my bodyweight', array['strength', 'consistency']::text[]),
      ('${F.clientB1}', 'Run a 10k', array['consistency']::text[]);

    insert into public.milestones (id, client_id, key, kind, title, achieved_on) values
      ('${F.milA1}', '${F.clientA1}', 'sessions:10', 'sessions', 'Your 10th workout', current_date - 3),
      ('${F.milB1}', '${F.clientB1}', 'sessions:10', 'sessions', 'Your 10th workout', current_date - 3);

    insert into public.hub_notes (id, client_id, coach_id, body) values
      ('${F.noteA1}', '${F.clientA1}', '${F.coachA}', 'Proud of your consistency this month.'),
      ('${F.noteB1}', '${F.clientB1}', '${F.coachB}', 'Great start.');

    -- Entries are dated explicitly. A1 has a check-in due today and entries two days old, so those are released; A2's only
    -- check-in was due a week ago, so an entry made today is still sealed.
    insert into public.quick_logs (id, client_id, log_date, training, nutrition, reasons, note, visibility, created_at) values
      ('${F.qlA1}', '${F.clientA1}', current_date - 2, 'off', 'mostly', array['stress']::text[], 'Long week at work', 'coach', now() - interval '2 days'),
      ('${F.qlA1p}', '${F.clientA1}', current_date - 3, 'off', 'off', array['low_motivation']::text[], 'PRIVATE: only for me', 'private', now() - interval '3 days'),
      ('${F.qlA2}', '${F.clientA2}', current_date, 'on_plan', 'on_plan', '{}', 'SEALED: not yet', 'coach', now()),
      ('${F.qlB1}', '${F.clientB1}', current_date - 2, 'mostly', 'on_plan', '{}', null, 'coach', now() - interval '2 days');

    insert into public.journal_entries (id, client_id, body, visibility, created_at) values
      ('${F.jrA1}', '${F.clientA1}', 'Struggled with snacking at night', 'coach', now() - interval '2 days'),
      ('${F.jrA1p}', '${F.clientA1}', 'PRIVATE: something I do not want to share', 'private', now() - interval '2 days'),
      ('${F.jrA2}', '${F.clientA2}', 'SEALED: I skipped Thursday', 'coach', now()),
      ('${F.jrB1}', '${F.clientB1}', 'B1 shared entry', 'coach', now() - interval '2 days');

    insert into public.recaps (id, client_id, coach_id, day_number, period_start, period_end, stats, caption, status, released_at) values
      ('${F.recapA1r}', '${F.clientA1}', '${F.coachA}', 30, current_date - 30, current_date, '{"sessions":12}', 'A great first month', 'released', now()),
      ('${F.recapA1d}', '${F.clientA1}', '${F.coachA}', 60, current_date - 60, current_date, '{"sessions":25}', 'draft caption', 'draft', null),
      ('${F.recapB1}', '${F.clientB1}', '${F.coachB}', 30, current_date - 30, current_date, '{"sessions":9}', '', 'released', now());

    insert into public.recap_shares (id, recap_id, client_id) values ('${F.shareA1}', '${F.recapA1r}', '${F.clientA1}');

    insert into public.session_media (id, client_id, session_id, exercise_id, kind, storage_path, mime_type, bytes, status) values
      ('${F.mediaA1}', '${F.clientA1}', '${F.sessA1}', '${F.exGlobal}', 'photo', '${F.clientA1}/${F.sessA1}/${F.mediaA1}.jpg', 'image/jpeg', 120000, 'uploaded'),
      ('${F.mediaA1p}', '${F.clientA1}', '${F.sessA1}', null, 'video', '${F.clientA1}/${F.sessA1}/${F.mediaA1p}.mp4', 'video/mp4', 5000000, 'pending'),
      ('${F.mediaA2}', '${F.clientA2}', '${F.sessA2}', null, 'photo', '${F.clientA2}/${F.sessA2}/${F.mediaA2}.jpg', 'image/jpeg', 90000, 'uploaded'),
      ('${F.mediaB1}', '${F.clientB1}', '${F.sessB1}', null, 'photo', '${F.clientB1}/${F.sessB1}/${F.mediaB1}.jpg', 'image/jpeg', 80000, 'uploaded');
    insert into public.session_media_comments (id, media_id, author_id, author_role, body) values ('${F.commentA1}', '${F.mediaA1}', '${F.coachA}', 'coach', 'Great depth');
    insert into public.workout_exercise_notes (session_id, client_id, exercise_id, note) values
      ('${F.sessA1}', '${F.clientA1}', '${F.exGlobal}', 'Left knee felt tight'),
      ('${F.sessA2}', '${F.clientA2}', '${F.exGlobal}', 'Easy day'),
      ('${F.sessB1}', '${F.clientB1}', '${F.exGlobal}', 'New PB attempt');
    insert into storage.objects (bucket_id, name) values
      ('session-media', '${F.clientA1}/${F.sessA1}/${F.mediaA1}.jpg'), ('session-media', '${F.clientA2}/${F.sessA2}/${F.mediaA2}.jpg'), ('session-media', '${F.clientB1}/${F.sessB1}/${F.mediaB1}.jpg');

    insert into public.request_templates (id, coach_id, name, type, title, instructions) values
      ('${F.tplA}', '${F.coachA}', 'Bench press form video', 'form_check_video', 'Bench press form check', 'Film one working set from the side.'),
      ('${F.tplB}', '${F.coachB}', 'Pump photo', 'photo', 'Post-workout pump photo', '');
    insert into public.coach_requests (id, coach_id, client_id, type, title, instructions, reminder_mode, status) values
      ('${F.reqA1}', '${F.coachA}', '${F.clientA1}', 'form_check_video', 'Squat form video', 'Side on, one working set', 'at_exercise', 'open'),
      ('${F.reqA1s}', '${F.coachA}', '${F.clientA1}', 'photo', 'Post-workout pump photo', '', 'end_of_workout', 'submitted'),
      ('${F.reqA1c}', '${F.coachA}', '${F.clientA1}', 'reflection', 'How did the block feel?', '', 'today_screen', 'closed'),
      ('${F.reqA2}', '${F.coachA}', '${F.clientA2}', 'weigh_in', 'Weekly weigh-in', '', 'today_screen', 'open'),
      ('${F.reqB1}', '${F.coachB}', '${F.clientB1}', 'posing_video', 'Posing video', '', 'end_of_workout', 'open');
    insert into public.request_submissions (id, request_id, client_id, kind, storage_path, mime_type, bytes, status) values
      ('${F.subA1}', '${F.reqA1s}', '${F.clientA1}', 'photo', '${F.clientA1}/${F.reqA1s}/${F.subA1}.jpg', 'image/jpeg', 110000, 'uploaded'),
      ('${F.subA1p}', '${F.reqA1}', '${F.clientA1}', 'video', '${F.clientA1}/${F.reqA1}/${F.subA1p}.mp4', 'video/mp4', 6000000, 'pending'),
      ('${F.subA2}', '${F.reqA2}', '${F.clientA2}', 'photo', '${F.clientA2}/${F.reqA2}/${F.subA2}.jpg', 'image/jpeg', 90000, 'uploaded'),
      ('${F.subB1}', '${F.reqB1}', '${F.clientB1}', 'photo', '${F.clientB1}/${F.reqB1}/${F.subB1}.jpg', 'image/jpeg', 80000, 'uploaded');
    insert into public.request_events (id, request_id, client_id, kind, surface) values
      ('${F.rqEvA1}', '${F.reqA1}', '${F.clientA1}', 'shown', 'exercise'),
      ('${F.rqEvA2}', '${F.reqA2}', '${F.clientA2}', 'passed', 'today'),
      ('${F.rqEvB1}', '${F.reqB1}', '${F.clientB1}', 'shown', 'finish');
    insert into public.request_suggestions (coach_id, client_id, key, decision) values
      ('${F.coachA}', '${F.clientA1}', 'week1-squat', 'dismissed'),
      ('${F.coachB}', '${F.clientB1}', 'week1-squat', 'sent');
    insert into storage.objects (bucket_id, name) values
      ('request-media', '${F.clientA1}/${F.reqA1s}/${F.subA1}.jpg'), ('request-media', '${F.clientA2}/${F.reqA2}/${F.subA2}.jpg'), ('request-media', '${F.clientB1}/${F.reqB1}/${F.subB1}.jpg');

    insert into public.coach_requests (id, coach_id, client_id, type, title, status) values ('${F.reqA1v}', '${F.coachA}', '${F.clientA1}', 'form_check_video', 'Deadlift form video', 'submitted');
    insert into public.request_submissions (id, request_id, client_id, kind, storage_path, mime_type, bytes, status) values
      ('${F.subA1v}', '${F.reqA1v}', '${F.clientA1}', 'video', '${F.clientA1}/${F.reqA1v}/${F.subA1v}.mp4', 'video/mp4', 7000000, 'uploaded');
    insert into public.session_reactions (id, client_id, session_id, author_id, author_role, reaction) values
      ('${F.reactA1}', '${F.clientA1}', '${F.sessA1}', '${F.coachA}', 'coach', 'fire'),
      ('${F.reactA2}', '${F.clientA2}', '${F.sessA2}', '${F.coachA}', 'coach', 'strong'),
      ('${F.reactB1}', '${F.clientB1}', '${F.sessB1}', '${F.coachB}', 'coach', 'clap');
    insert into public.session_comments (id, client_id, session_id, author_id, author_role, body) values
      ('${F.scmA1}', '${F.clientA1}', '${F.sessA1}', '${F.coachA}', 'coach', 'Strong session'),
      ('${F.scmA2}', '${F.clientA2}', '${F.sessA2}', '${F.coachA}', 'coach', 'Nice and steady'),
      ('${F.scmB1}', '${F.clientB1}', '${F.sessB1}', '${F.coachB}', 'coach', 'Good work');
    insert into public.request_submission_notes (id, submission_id, client_id, author_id, at_seconds, body) values
      ('${F.rsnA1}', '${F.subA1v}', '${F.clientA1}', '${F.coachA}', 8.5, 'Hips rise first here'),
      ('${F.rsnA2}', '${F.subA2}', '${F.clientA2}', '${F.coachA}', 3, 'Nice'),
      ('${F.rsnB1}', '${F.subB1}', '${F.clientB1}', '${F.coachB}', 2, 'Good');
    insert into public.readiness_checks (id, client_id, check_date, sleep, soreness, energy) values
      ('${F.rdA1}', '${F.clientA1}', current_date, 2, 1, 3),
      ('${F.rdA2}', '${F.clientA2}', current_date, 3, 2, 2),
      ('${F.rdB1}', '${F.clientB1}', current_date, 1, 3, 1);
    insert into public.progression_decisions (coach_id, client_id, key, decision) values
      ('${F.coachA}', '${F.clientA1}', 'ex-a:62.5', 'dismissed'),
      ('${F.coachB}', '${F.clientB1}', 'ex-b:60', 'approved');

    insert into public.exercise_import_map (source, external_id, exercise_id) values ('free-exercise-db', 'Test_Global_Move', '${F.exGlobal}');
    insert into public.exercise_favourites (profile_id, exercise_id) values ('${F.a1}', '${F.exGlobal}'), ('${F.coachA}', '${F.exGlobal}');
    insert into public.exercise_coach_notes (coach_id, exercise_id, cues, video_url) values ('${F.coachA}', '${F.exGlobal}', 'Brace first, then lower', 'https://youtu.be/example');
    insert into public.exercise_requests (id, coach_id, name, note) values
      ('${F.exReqA}', '${F.coachA}', 'Cable Face Pull Variation', 'Please add'),
      ('${F.exReqB}', '${F.coachB}', 'Landmine Row', '');

    insert into public.analytics_events (id, user_id, client_id, name) values
      ('${F.evA1}', '${F.a1}', '${F.clientA1}', 'hub_viewed'),
      ('${F.evB1}', '${F.b1}', '${F.clientB1}', 'hub_viewed');
  `);
}

async function seedVideo(db: PGlite): Promise<void> {
  const video = (id: string, coach: string, client: string, kind: string, status: string, by: string, extra = "null, null") =>
    `('${id}', '${coach}', '${client}', '${kind}', '${status}', '${by}', ${extra})`;
  await db.exec(`
    insert into public.video_messages (id, coach_id, client_id, kind, status, created_by, checkin_id, parent_id) values
      ${video(F.videoA1, F.coachA, F.clientA1, "coach_review", "published", F.coachA, `'${F.ciA1s}', null`)},
      ${video(F.videoA1d, F.coachA, F.clientA1, "coach_review", "ready", F.coachA)},
      ${video(F.videoA1r, F.coachA, F.clientA1, "client_reply", "published", F.a1, `null, '${F.videoA1}'`)},
      ${video(F.videoA1rd, F.coachA, F.clientA1, "client_reply", "ready", F.a1, `null, '${F.videoA1}'`)},
      ${video(F.videoA2, F.coachA, F.clientA2, "coach_review", "published", F.coachA)},
      ${video(F.videoB1, F.coachB, F.clientB1, "coach_review", "published", F.coachB)},
      ${video(F.videoA1x, F.coachA, F.clientA1, "coach_review", "deleted", F.coachA)};
    insert into public.video_assets (video_id, provider, upload_id, asset_id, playback_id) values
      ('${F.videoA1}', 'mock', 'up-a1', 'asset-a1', 'play-a1'), ('${F.videoB1}', 'mock', 'up-b1', 'asset-b1', 'play-b1');
    insert into public.video_deletions (provider, asset_id) values ('mock', 'asset-old');
    insert into public.demo_rate_limits (bucket, window_start) values ('signin:fixture', now());
    insert into public.video_upload_grants (user_id, video_id) values ('${F.coachA}', '${F.videoA1}'), ('${F.coachB}', '${F.videoB1}');
    insert into public.video_transcripts (video_id, text, vtt, status) values
      ('${F.videoA1}', 'Nice squats this week', 'WEBVTT', 'ready'),
      ('${F.videoA1d}', 'Draft words', 'WEBVTT', 'ready'),
      ('${F.videoA2}', 'A2 words', 'WEBVTT', 'ready'),
      ('${F.videoB1}', 'B1 words', 'WEBVTT', 'ready');
    insert into public.video_chapters (id, video_id, start_s, title, source, approved) values
      ('${F.chapterA1}', '${F.videoA1}', 4, 'Weight trend', 'coach', false),
      ('${F.chapterA1ai}', '${F.videoA1}', 30, 'Suggested by AI', 'ai', false),
      ('${F.chapterB1}', '${F.videoB1}', 1, 'Hello', 'coach', false);
    insert into public.video_summaries (video_id, summary, action_items) values
      ('${F.videoA1}', '["Draft point"]', '[]'),
      ('${F.videoB1}', '["B1 point"]', '[]');
    update public.video_summaries set approved_by_coach = true where video_id = '${F.videoB1}';
    insert into public.video_views (video_id, viewer_id, watched_seconds, last_position_s) values
      ('${F.videoA1}', '${F.a1}', 12, 12), ('${F.videoB1}', '${F.b1}', 3, 3);
    insert into public.video_comments (id, video_id, author_id, author_role, t_s, body) values
      ('${F.vcommentA1}', '${F.videoA1}', '${F.coachA}', 'coach', 5, 'Watch this part'),
      ('${F.vcommentB1}', '${F.videoB1}', '${F.coachB}', 'coach', 1, 'Hi');
    insert into public.video_cost_log (id, coach_id, video_id, provider, kind, minutes) values
      ('${F.vcostA}', '${F.coachA}', '${F.videoA1}', 'mock', 'processing', 8),
      ('${F.vcostB}', '${F.coachB}', '${F.videoB1}', 'mock', 'processing', 3);
  `);
}
