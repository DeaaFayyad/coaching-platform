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
} as const;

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
