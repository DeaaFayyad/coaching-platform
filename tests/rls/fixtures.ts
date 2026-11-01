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
}
