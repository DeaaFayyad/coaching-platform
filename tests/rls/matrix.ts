import { F, type ActorKey } from "./fixtures";

/**
 * One entry per public table. The generic suite (matrix.test.ts) runs every case; the meta suite
 * (meta.test.ts) fails if a table exists that isn't listed here, so no table can ship without RLS tests.
 * Policy classes are defined in PLAN.md section 5.2.
 */
export type PolicyClass = "P1" | "P1w" | "P2" | "P3" | "P4" | "P5" | "P6" | "P7" | "SPECIAL";

export interface ReadCase {
  actor: ActorKey;
  /** SQL predicate selecting a known fixture row. */
  where: string;
  expect: "some" | "none";
}

export interface WriteCase {
  actor: ActorKey;
  sql: string;
  params?: unknown[];
  note: string;
}

export interface TableSpec {
  cls: PolicyClass;
  reads: ReadCase[];
  /** Each must error out or affect zero rows. */
  denied: WriteCase[];
  /** Each must succeed and affect at least one row. */
  allowed: WriteCase[];
}

const q = (v: string) => `'${v}'`;

/** Reads for a table where rows hang off `client_id`: client sees own (if `clientCanRead`), coach sees theirs. */
export function clientScopedReads(column: string, clientCanRead = true): ReadCase[] {
  const own = clientCanRead ? "some" : "none";
  return [
    { actor: "a1", where: `${column} = ${q(F.clientA1)}`, expect: own },
    { actor: "a1", where: `${column} = ${q(F.clientA2)}`, expect: "none" },
    { actor: "a1", where: `${column} = ${q(F.clientB1)}`, expect: "none" },
    { actor: "a2", where: `${column} = ${q(F.clientA1)}`, expect: "none" },
    { actor: "b1", where: `${column} = ${q(F.clientA1)}`, expect: "none" },
    { actor: "coachA", where: `${column} = ${q(F.clientA1)}`, expect: "some" },
    { actor: "coachA", where: `${column} = ${q(F.clientA2)}`, expect: "some" },
    { actor: "coachA", where: `${column} = ${q(F.clientB1)}`, expect: "none" },
    { actor: "coachB", where: `${column} = ${q(F.clientA1)}`, expect: "none" },
    { actor: "coachB", where: `${column} = ${q(F.clientB1)}`, expect: "some" },
    { actor: "stranger", where: `${column} = ${q(F.clientA1)}`, expect: "none" },
    { actor: "anon", where: `${column} = ${q(F.clientA1)}`, expect: "none" },
  ];
}

/** Reads for the program tree: the owning coach sees all of their programs; a client only their assigned one. */
export function programScopedReads(column: string): ReadCase[] {
  return [
    { actor: "a1", where: `${column} = ${q(F.programA1)}`, expect: "some" },
    { actor: "a1", where: `${column} = ${q(F.templateA)}`, expect: "none" }, // templates are never visible to clients
    { actor: "a1", where: `${column} = ${q(F.programB1)}`, expect: "none" },
    { actor: "a2", where: `${column} = ${q(F.programA1)}`, expect: "none" },
    { actor: "b1", where: `${column} = ${q(F.programA1)}`, expect: "none" },
    { actor: "coachA", where: `${column} = ${q(F.programA1)}`, expect: "some" },
    { actor: "coachA", where: `${column} = ${q(F.templateA)}`, expect: "some" },
    { actor: "coachA", where: `${column} = ${q(F.programB1)}`, expect: "none" },
    { actor: "coachB", where: `${column} = ${q(F.programA1)}`, expect: "none" },
    { actor: "coachB", where: `${column} = ${q(F.programB1)}`, expect: "some" },
    { actor: "stranger", where: `${column} = ${q(F.programA1)}`, expect: "none" },
    { actor: "anon", where: `${column} = ${q(F.programA1)}`, expect: "none" },
  ];
}

/** Same idea as programScopedReads, for meal plans: a client sees only their own assigned plan, never templates. */
export function planScopedReads(column: string): ReadCase[] {
  return [
    { actor: "a1", where: `${column} = ${q(F.planA1)}`, expect: "some" },
    { actor: "a1", where: `${column} = ${q(F.planTemplateA)}`, expect: "none" },
    { actor: "a1", where: `${column} = ${q(F.planB1)}`, expect: "none" },
    { actor: "a2", where: `${column} = ${q(F.planA1)}`, expect: "none" },
    { actor: "coachA", where: `${column} = ${q(F.planA1)}`, expect: "some" },
    { actor: "coachA", where: `${column} = ${q(F.planTemplateA)}`, expect: "some" },
    { actor: "coachA", where: `${column} = ${q(F.planB1)}`, expect: "none" },
    { actor: "coachB", where: `${column} = ${q(F.planA1)}`, expect: "none" },
    { actor: "coachB", where: `${column} = ${q(F.planB1)}`, expect: "some" },
    { actor: "stranger", where: `${column} = ${q(F.planA1)}`, expect: "none" },
    { actor: "anon", where: `${column} = ${q(F.planA1)}`, expect: "none" },
  ];
}

export const matrix: Record<string, TableSpec> = {
  // ------------------------------------------------------------------------------------------
  profiles: {
    cls: "SPECIAL",
    reads: [
      { actor: "a1", where: `id = ${q(F.a1)}`, expect: "some" },
      { actor: "a1", where: `id = ${q(F.coachA)}`, expect: "some" }, // my coach
      { actor: "a1", where: `id = ${q(F.a2)}`, expect: "none" }, // another client of my coach
      { actor: "a1", where: `id = ${q(F.b1)}`, expect: "none" },
      { actor: "a1", where: `id = ${q(F.coachB)}`, expect: "none" },
      { actor: "coachA", where: `id = ${q(F.coachA)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.a1)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.a2)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.b1)}`, expect: "none" },
      { actor: "coachA", where: `id = ${q(F.coachB)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.a1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.b1)}`, expect: "some" },
      { actor: "stranger", where: `id = ${q(F.a1)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.coachA)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.a1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `update public.profiles set role = 'coach' where id = ${q(F.a1)}`, note: "client cannot promote themselves to coach" },
      { actor: "a1", sql: `update public.profiles set email = 'evil@test.local' where id = ${q(F.a1)}`, note: "email is immutable to users" },
      { actor: "a1", sql: `update public.profiles set consented_at = null where id = ${q(F.a1)}`, note: "consent record is immutable to users" },
      { actor: "a1", sql: `update public.profiles set full_name = 'Hacked' where id = ${q(F.a2)}`, note: "cannot edit another client's profile" },
      { actor: "a1", sql: `update public.profiles set full_name = 'Hacked' where id = ${q(F.coachA)}`, note: "cannot edit my coach's profile" },
      { actor: "coachA", sql: `update public.profiles set full_name = 'Hacked' where id = ${q(F.a1)}`, note: "coach cannot edit a client's profile" },
      { actor: "a1", sql: `delete from public.profiles where id = ${q(F.a1)}`, note: "profiles cannot be deleted by users" },
      {
        actor: "stranger",
        sql: `insert into public.profiles (id, role, full_name, email) values (${q(F.stranger)}, 'coach', 'Sneaky', 'stranger@test.local')`,
        note: "a login without a profile cannot self-assign a role",
      },
      {
        actor: "coachA",
        sql: `insert into public.profiles (id, role, full_name, email) values (gen_random_uuid(), 'client', 'Fake', 'fake@test.local')`,
        note: "users cannot create profiles",
      },
    ],
    allowed: [
      { actor: "a1", sql: `update public.profiles set full_name = 'Client A1 (edited)', timezone = 'Australia/Perth' where id = ${q(F.a1)}`, note: "edit own display name and timezone" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  coaches: {
    cls: "SPECIAL",
    reads: [
      { actor: "a1", where: `id = ${q(F.coachA)}`, expect: "some" }, // brand fields of my coach
      { actor: "a1", where: `id = ${q(F.coachB)}`, expect: "none" },
      { actor: "coachA", where: `id = ${q(F.coachA)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.coachB)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.coachA)}`, expect: "none" },
      { actor: "b1", where: `id = ${q(F.coachA)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.coachA)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.coachA)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `update public.coaches set brand_colour = '#ff0000' where id = ${q(F.coachA)}`, note: "client cannot restyle the coach" },
      { actor: "coachA", sql: `update public.coaches set brand_colour = '#ff0000' where id = ${q(F.coachB)}`, note: "coach cannot edit another coach" },
      { actor: "coachA", sql: `update public.coaches set brand_colour = 'not-a-colour' where id = ${q(F.coachA)}`, note: "brand colour must be #rrggbb" },
      { actor: "stranger", sql: `insert into public.coaches (id) values (${q(F.stranger)})`, note: "cannot become a coach by inserting a row" },
      { actor: "coachA", sql: `delete from public.coaches where id = ${q(F.coachA)}`, note: "coaches cannot delete themselves via the API" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.coaches set brand_colour = '#2563eb', business_name = 'New name' where id = ${q(F.coachA)}`, note: "coach edits own branding" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  clients: {
    cls: "SPECIAL",
    reads: [
      { actor: "a1", where: `id = ${q(F.clientA1)}`, expect: "some" },
      { actor: "a1", where: `id = ${q(F.clientA2)}`, expect: "none" },
      { actor: "a1", where: `id = ${q(F.clientB1)}`, expect: "none" },
      { actor: "coachA", where: `id = ${q(F.clientA1)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.clientA2)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.clientA3)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.clientB1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.clientA1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.clientB1)}`, expect: "some" },
      { actor: "stranger", where: `id = ${q(F.clientA1)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.clientA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `update public.clients set goal_text = 'my own goal' where id = ${q(F.clientA1)}`, note: "clients cannot edit their own client record" },
      { actor: "a1", sql: `update public.clients set status = 'archived' where id = ${q(F.clientA2)}`, note: "client cannot touch another client" },
      { actor: "a1", sql: `delete from public.clients where id = ${q(F.clientA1)}`, note: "client cannot delete via the API (self-deletion is a server action)" },
      { actor: "coachA", sql: `update public.clients set status = 'archived' where id = ${q(F.clientB1)}`, note: "coach cannot edit another coach's client" },
      { actor: "coachA", sql: `update public.clients set coach_id = ${q(F.coachB)} where id = ${q(F.clientA1)}`, note: "coach cannot hand a client to another coach" },
      { actor: "coachA", sql: `update public.clients set profile_id = ${q(F.stranger)} where id = ${q(F.clientA3)}`, note: "coach cannot link a client to an arbitrary login" },
      {
        actor: "coachA",
        sql: `insert into public.clients (coach_id, full_name, email) values (${q(F.coachB)}, 'Planted', 'planted@test.local')`,
        note: "coach cannot add a client to another coach",
      },
      {
        actor: "coachA",
        sql: `insert into public.clients (coach_id, profile_id, full_name, email) values (${q(F.coachA)}, ${q(F.stranger)}, 'Linked', 'linked@test.local')`,
        note: "coach cannot create a pre-linked client",
      },
      { actor: "coachA", sql: `delete from public.clients where id = ${q(F.clientA1)}`, note: "linked clients cannot be hard-deleted by the coach (archive instead)" },
      { actor: "coachB", sql: `delete from public.clients where id = ${q(F.clientA3)}`, note: "coach cannot delete another coach's client" },
      {
        actor: "stranger",
        sql: `insert into public.clients (coach_id, full_name, email) values (${q(F.coachA)}, 'Nope', 'nope@test.local')`,
        note: "non-coach cannot create clients",
      },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.clients set status = 'paused', goal_text = 'Lean out for summer' where id = ${q(F.clientA1)}`, note: "coach edits own client" },
      { actor: "coachA", sql: `insert into public.clients (coach_id, full_name, email) values (${q(F.coachA)}, 'New Client', 'new@test.local')`, note: "coach adds a client" },
      { actor: "coachA", sql: `delete from public.clients where id = ${q(F.clientA3)}`, note: "coach deletes a client who never accepted" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  client_private: {
    cls: "P3",
    reads: clientScopedReads("client_id", false),
    denied: [
      { actor: "a1", sql: `update public.client_private set notes = 'hello' where client_id = ${q(F.clientA1)}`, note: "client cannot edit coach notes" },
      { actor: "a1", sql: `delete from public.client_private where client_id = ${q(F.clientA1)}`, note: "client cannot delete coach notes" },
      { actor: "coachA", sql: `update public.client_private set notes = 'hello' where client_id = ${q(F.clientB1)}`, note: "coach cannot edit another coach's notes" },
      { actor: "coachA", sql: `update public.client_private set client_id = ${q(F.clientB1)} where client_id = ${q(F.clientA1)}`, note: "notes cannot be re-pointed at another coach's client" },
      { actor: "coachA", sql: `insert into public.client_private (client_id) values (${q(F.clientB1)})`, note: "cannot create private data for another coach's client" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.client_private set notes = 'Prefers morning sessions', tags = '{"vip","knee"}' where client_id = ${q(F.clientA1)}`, note: "coach edits notes and tags" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  invites: {
    cls: "P3",
    reads: [
      { actor: "coachA", where: `id = ${q(F.inviteA3)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.inviteB1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.inviteA3)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.inviteB1)}`, expect: "some" },
      { actor: "a1", where: `id = ${q(F.inviteA3)}`, expect: "none" },
      { actor: "b1", where: `id = ${q(F.inviteB1)}`, expect: "none" }, // even the invited client themself
      { actor: "stranger", where: `id = ${q(F.inviteA3)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.inviteA3)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `update public.invites set revoked_at = now() where id = ${q(F.inviteA3)}`, note: "client cannot revoke invites" },
      { actor: "coachA", sql: `update public.invites set accepted_at = now() where id = ${q(F.inviteA3)}`, note: "acceptance can only be recorded by the server" },
      { actor: "coachA", sql: `update public.invites set token_hash = 'known-hash' where id = ${q(F.inviteA3)}`, note: "token hash is immutable" },
      { actor: "coachA", sql: `update public.invites set revoked_at = now() where id = ${q(F.inviteB1)}`, note: "coach cannot touch another coach's invite" },
      {
        actor: "coachA",
        sql: `insert into public.invites (client_id, coach_id, email, token_hash, expires_at) values (${q(F.clientB1)}, ${q(F.coachA)}, 'b1@test.local', 'x', now() + interval '1 day')`,
        note: "coach cannot invite someone else's client",
      },
      {
        actor: "coachA",
        sql: `insert into public.invites (client_id, coach_id, email, token_hash, expires_at) values (${q(F.clientA1)}, ${q(F.coachB)}, 'a1@test.local', 'y', now() + interval '1 day')`,
        note: "coach cannot create an invite attributed to another coach",
      },
      {
        actor: "a1",
        sql: `insert into public.invites (client_id, coach_id, email, token_hash, expires_at) values (${q(F.clientA1)}, ${q(F.coachA)}, 'a1@test.local', 'z', now() + interval '1 day')`,
        note: "client cannot mint invites",
      },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.invites set revoked_at = now() where id = ${q(F.inviteA3)}`, note: "coach revokes their invite" },
      {
        actor: "coachA",
        sql: `insert into public.invites (client_id, coach_id, email, token_hash, expires_at) values (${q(F.clientA2)}, ${q(F.coachA)}, 'a2@test.local', 'fresh-hash', now() + interval '14 days')`,
        note: "coach creates an invite for their own client",
      },
    ],
  },

  // ------------------------------------------------------------------------------------------
  exercises: {
    cls: "SPECIAL",
    reads: [
      { actor: "a1", where: `id = ${q(F.exGlobal)}`, expect: "some" },
      { actor: "a1", where: `id = ${q(F.exA)}`, expect: "some" }, // my coach's custom exercise
      { actor: "a1", where: `id = ${q(F.exB)}`, expect: "none" },
      { actor: "coachA", where: `id = ${q(F.exGlobal)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.exA)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.exB)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.exA)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.exB)}`, expect: "some" },
      { actor: "b1", where: `id = ${q(F.exA)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.exGlobal)}`, expect: "none" }, // no profile, no access, even to the library
      { actor: "anon", where: `id = ${q(F.exGlobal)}`, expect: "none" },
    ],
    denied: [
      { actor: "coachA", sql: `insert into public.exercises (owner_coach_id, name, muscle_group) values (null, 'Sneaky Built-in', 'chest')`, note: "coaches cannot add to the built-in library" },
      { actor: "coachA", sql: `insert into public.exercises (owner_coach_id, name, muscle_group) values (${q(F.coachB)}, 'Planted', 'chest')`, note: "cannot add exercises to another coach" },
      { actor: "a1", sql: `insert into public.exercises (owner_coach_id, name, muscle_group) values (${q(F.a1)}, 'Client Made', 'chest')`, note: "clients cannot create exercises" },
      { actor: "coachA", sql: `update public.exercises set name = 'Renamed' where id = ${q(F.exGlobal)}`, note: "built-in exercises are read-only" },
      { actor: "coachA", sql: `update public.exercises set name = 'Renamed' where id = ${q(F.exB)}`, note: "cannot edit another coach's exercise" },
      { actor: "coachA", sql: `update public.exercises set owner_coach_id = ${q(F.coachB)} where id = ${q(F.exA)}`, note: "ownership cannot be transferred" },
      { actor: "a1", sql: `update public.exercises set name = 'Renamed' where id = ${q(F.exA)}`, note: "clients cannot edit exercises" },
      { actor: "coachA", sql: `delete from public.exercises where id = ${q(F.exGlobal)}`, note: "built-in exercises cannot be deleted" },
      { actor: "coachA", sql: `insert into public.exercises (owner_coach_id, name, muscle_group, video_url) values (${q(F.coachA)}, 'Bad Link', 'chest', 'javascript:alert(1)')`, note: "video links must be https" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.exercises (owner_coach_id, name, muscle_group, equipment, video_url) values (${q(F.coachA)}, 'My Cable Row', 'back', 'cable', 'https://example.com/video')`, note: "coach adds a custom exercise" },
      { actor: "coachA", sql: `update public.exercises set name = 'Renamed Custom', archived_at = now() where id = ${q(F.exA)}`, note: "coach edits/archives their own exercise" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  programs: {
    cls: "P2",
    reads: programScopedReads("id"),
    denied: [
      { actor: "a1", sql: `update public.programs set name = 'My own plan' where id = ${q(F.programA1)}`, note: "client cannot edit their program" },
      { actor: "a1", sql: `delete from public.programs where id = ${q(F.programA1)}`, note: "client cannot delete their program" },
      { actor: "a1", sql: `insert into public.programs (coach_id, client_id, is_template, name) values (${q(F.coachA)}, ${q(F.clientA1)}, false, 'Self assigned')`, note: "client cannot create programs" },
      { actor: "coachA", sql: `insert into public.programs (coach_id, client_id, is_template, name, status) values (${q(F.coachA)}, ${q(F.clientB1)}, false, 'Plant on B1', 'completed')`, note: "coach cannot assign to another coach's client" },
      { actor: "coachA", sql: `insert into public.programs (coach_id, client_id, is_template, name) values (${q(F.coachB)}, null, true, 'As coach B')`, note: "cannot create programs attributed to another coach" },
      { actor: "coachA", sql: `insert into public.programs (coach_id, client_id, is_template, name, status) values (${q(F.coachA)}, ${q(F.clientA1)}, false, 'Second active', 'active')`, note: "only one active program per client" },
      { actor: "coachA", sql: `update public.programs set client_id = ${q(F.clientA2)} where id = ${q(F.programA1)}`, note: "a program cannot be moved to another client" },
      { actor: "coachA", sql: `update public.programs set coach_id = ${q(F.coachB)} where id = ${q(F.templateA)}`, note: "a program cannot be handed to another coach" },
      { actor: "coachB", sql: `update public.programs set name = 'Hijack' where id = ${q(F.programA1)}`, note: "another coach cannot edit" },
      { actor: "coachB", sql: `delete from public.programs where id = ${q(F.templateA)}`, note: "another coach cannot delete" },
      { actor: "coachA", sql: `insert into public.programs (coach_id, client_id, is_template, name) values (${q(F.coachA)}, null, false, 'Inconsistent')`, note: "a non-template must have a client" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.programs set name = 'Renamed', schedule_weekdays = '{0,2,4}' where id = ${q(F.programA1)}`, note: "coach edits a client's program" },
      { actor: "coachA", sql: `insert into public.programs (coach_id, is_template, name) values (${q(F.coachA)}, true, 'Another template')`, note: "coach creates a template" },
      { actor: "coachA", sql: `insert into public.programs (coach_id, client_id, is_template, name, start_date) values (${q(F.coachA)}, ${q(F.clientA2)}, false, 'For A2', current_date)`, note: "coach assigns a program to their client" },
      { actor: "coachA", sql: `delete from public.programs where id = ${q(F.templateA)}`, note: "coach deletes a template" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  program_weeks: {
    cls: "P2",
    reads: programScopedReads("program_id"),
    denied: [
      { actor: "a1", sql: `update public.program_weeks set name = 'Hacked' where id = ${q(F.weekA1)}`, note: "client cannot edit their program's weeks" },
      { actor: "a1", sql: `insert into public.program_weeks (program_id, position) values (${q(F.programA1)}, 5)`, note: "client cannot add weeks" },
      { actor: "a1", sql: `delete from public.program_weeks where id = ${q(F.weekA1)}`, note: "client cannot delete weeks" },
      { actor: "coachA", sql: `insert into public.program_weeks (program_id, position) values (${q(F.programB1)}, 5)`, note: "coach cannot add weeks to another coach's program" },
      { actor: "coachA", sql: `update public.program_weeks set program_id = ${q(F.templateA)} where id = ${q(F.weekA1)}`, note: "a week cannot move to another program" },
      { actor: "coachB", sql: `delete from public.program_weeks where id = ${q(F.weekA1)}`, note: "another coach cannot delete weeks" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.program_weeks set name = 'Deload' where id = ${q(F.weekA1)}`, note: "coach renames a week" },
      { actor: "coachA", sql: `insert into public.program_weeks (program_id, position, name) values (${q(F.programA1)}, 1, 'Week 2')`, note: "coach adds a week" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  program_days: {
    cls: "P2",
    reads: programScopedReads("program_id"),
    denied: [
      { actor: "a1", sql: `update public.program_days set name = 'Hacked' where id = ${q(F.dayA1)}`, note: "client cannot edit days" },
      { actor: "a1", sql: `delete from public.program_days where id = ${q(F.dayA1)}`, note: "client cannot delete days" },
      {
        actor: "coachA",
        sql: `insert into public.program_days (program_id, week_id, position, name) values (${q(F.programB1)}, ${q(F.weekB1)}, 3, 'Planted')`,
        note: "coach cannot add days to another coach's program",
      },
      {
        actor: "coachA",
        sql: `insert into public.program_days (program_id, week_id, position, name) values (${q(F.templateA)}, ${q(F.weekA1)}, 3, 'Mismatched')`,
        note: "a day's program must match its week's program",
      },
      { actor: "coachB", sql: `update public.program_days set name = 'Hijack' where id = ${q(F.dayA1)}`, note: "another coach cannot edit days" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.program_days set name = 'Push', notes = 'Keep it smooth' where id = ${q(F.dayA1)}`, note: "coach edits a day" },
      { actor: "coachA", sql: `insert into public.program_days (program_id, week_id, position, name) values (${q(F.programA1)}, ${q(F.weekA1)}, 1, 'Pull')`, note: "coach adds a day" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  program_exercises: {
    cls: "P2",
    reads: programScopedReads("program_id"),
    denied: [
      { actor: "a1", sql: `update public.program_exercises set sets = 10 where id = ${q(F.peA1)}`, note: "client cannot change prescribed sets" },
      { actor: "a1", sql: `delete from public.program_exercises where id = ${q(F.peA1)}`, note: "client cannot delete prescribed exercises" },
      {
        actor: "coachA",
        sql: `insert into public.program_exercises (program_id, day_id, position, exercise_id, sets, reps) values (${q(F.programB1)}, ${q(F.dayB1)}, 4, ${q(F.exGlobal)}, 3, '10')`,
        note: "coach cannot add exercises to another coach's program",
      },
      {
        actor: "coachA",
        sql: `insert into public.program_exercises (program_id, day_id, position, exercise_id, sets, reps) values (${q(F.programA1)}, ${q(F.dayA1)}, 4, ${q(F.exGlobal)}, 99, '10')`,
        note: "sets are capped at 20",
      },
      { actor: "coachB", sql: `update public.program_exercises set sets = 1 where id = ${q(F.peA1)}`, note: "another coach cannot edit" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.program_exercises set sets = 4, reps = '6-8', target_rpe = 8.5, rest_seconds = 150 where id = ${q(F.peA1)}`, note: "coach edits prescription" },
      {
        actor: "coachA",
        sql: `insert into public.program_exercises (program_id, day_id, position, exercise_id, sets, reps) values (${q(F.programA1)}, ${q(F.dayA1)}, 1, ${q(F.exA)}, 3, '12')`,
        note: "coach adds an exercise (including their own custom one)",
      },
    ],
  },

  // ------------------------------------------------------------------------------------------
  workout_sessions: {
    cls: "P1",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.workout_sessions (client_id, title, performed_on) values (${q(F.clientA2)}, 'Fake', current_date)`, note: "client cannot log for another client" },
      { actor: "a1", sql: `insert into public.workout_sessions (client_id, program_id, title, performed_on) values (${q(F.clientA1)}, ${q(F.programB1)}, 'Borrowed', current_date)`, note: "cannot attach a session to a program they can't see" },
      { actor: "a1", sql: `update public.workout_sessions set notes = 'x' where id = ${q(F.sessA2)}`, note: "client cannot edit another client's session" },
      { actor: "a1", sql: `delete from public.workout_sessions where id = ${q(F.sessA2)}`, note: "client cannot delete another client's session" },
      { actor: "a1", sql: `update public.workout_sessions set client_id = ${q(F.clientA2)} where id = ${q(F.sessA1)}`, note: "a session cannot be reassigned" },
      { actor: "coachA", sql: `insert into public.workout_sessions (client_id, title, performed_on) values (${q(F.clientA1)}, 'Coach logged', current_date)`, note: "coach cannot log workouts for a client" },
      { actor: "coachA", sql: `update public.workout_sessions set notes = 'edited by coach' where id = ${q(F.sessA1)}`, note: "coach has read-only access to logs" },
      { actor: "coachA", sql: `delete from public.workout_sessions where id = ${q(F.sessA1)}`, note: "coach cannot delete a client's log" },
      { actor: "b1", sql: `update public.workout_sessions set notes = 'x' where id = ${q(F.sessA1)}`, note: "clients of other coaches cannot edit" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.workout_sessions (client_id, program_id, program_day_id, title, performed_on) values (${q(F.clientA1)}, ${q(F.programA1)}, ${q(F.dayA1)}, 'Upper', current_date)`, note: "client starts a session on their program" },
      { actor: "a1", sql: `update public.workout_sessions set notes = 'Felt strong' where id = ${q(F.sessA1)}`, note: "client edits their own session" },
      { actor: "a1", sql: `delete from public.workout_sessions where id = ${q(F.sessA1)}`, note: "client deletes their own session" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  workout_sets: {
    cls: "P1",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.workout_sets (session_id, client_id, exercise_id, position, set_number, reps, weight_kg) values (${q(F.sessA2)}, ${q(F.clientA2)}, ${q(F.exGlobal)}, 0, 2, 5, 40)`, note: "client cannot add sets to another client's session" },
      { actor: "a1", sql: `insert into public.workout_sets (session_id, client_id, exercise_id, position, set_number, reps, weight_kg) values (${q(F.sessA2)}, ${q(F.clientA1)}, ${q(F.exGlobal)}, 0, 2, 5, 40)`, note: "a set's client must match its session's client" },
      { actor: "a1", sql: `update public.workout_sets set weight_kg = 500 where id = ${q(F.setA2)}`, note: "client cannot edit another client's sets" },
      { actor: "a1", sql: `delete from public.workout_sets where id = ${q(F.setA2)}`, note: "client cannot delete another client's sets" },
      { actor: "a1", sql: `update public.workout_sets set session_id = ${q(F.sessA2)} where id = ${q(F.setA1)}`, note: "a set cannot move sessions" },
      { actor: "coachA", sql: `update public.workout_sets set weight_kg = 500 where id = ${q(F.setA1)}`, note: "coach has read-only access to sets" },
      { actor: "coachA", sql: `insert into public.workout_sets (session_id, client_id, exercise_id, position, set_number, reps, weight_kg) values (${q(F.sessA1)}, ${q(F.clientA1)}, ${q(F.exGlobal)}, 0, 9, 5, 40)`, note: "coach cannot add sets" },
      { actor: "a1", sql: `insert into public.workout_sets (session_id, client_id, exercise_id, position, set_number, reps, weight_kg) values (${q(F.sessA1)}, ${q(F.clientA1)}, ${q(F.exGlobal)}, 0, 9, 5, 5000)`, note: "weights are bounded" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.workout_sets (session_id, client_id, exercise_id, position, set_number, reps, weight_kg, rpe) values (${q(F.sessA1)}, ${q(F.clientA1)}, ${q(F.exGlobal)}, 0, 2, 8, 62.5, 8.5)`, note: "client logs a set" },
      { actor: "a1", sql: `update public.workout_sets set reps = 9 where id = ${q(F.setA1)}`, note: "client edits their set" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  personal_records: {
    cls: "P1",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.personal_records (client_id, session_id, exercise_id, type, value, achieved_on) values (${q(F.clientA2)}, ${q(F.sessA2)}, ${q(F.exGlobal)}, 'est_1rm', 300, current_date)`, note: "client cannot write PRs for another client" },
      { actor: "a1", sql: `update public.personal_records set value = 999 where id = ${q(F.prA2)}`, note: "client cannot edit another client's PRs" },
      { actor: "a1", sql: `delete from public.personal_records where id = ${q(F.prA2)}`, note: "client cannot delete another client's PRs" },
      { actor: "coachA", sql: `update public.personal_records set value = 999 where id = ${q(F.prA1)}`, note: "coach has read-only access to PRs" },
      { actor: "coachA", sql: `insert into public.personal_records (client_id, session_id, exercise_id, type, value, achieved_on) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.exGlobal)}, 'est_1rm', 300, current_date)`, note: "coach cannot invent PRs" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.personal_records (client_id, session_id, exercise_id, type, value, previous_value, achieved_on) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.exGlobal)}, 'est_1rm', 76, null, current_date)`, note: "server records a PR on the client's behalf" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  foods: {
    cls: "SPECIAL",
    reads: [
      { actor: "a1", where: `id = ${q(F.foodA)}`, expect: "some" }, // my coach's food
      { actor: "a1", where: `id = ${q(F.foodA1)}`, expect: "some" }, // my own unverified food
      { actor: "a1", where: `id = ${q(F.foodB)}`, expect: "none" },
      { actor: "a2", where: `id = ${q(F.foodA)}`, expect: "some" },
      { actor: "a2", where: `id = ${q(F.foodA1)}`, expect: "none" }, // another client's unverified food stays private
      { actor: "a2", where: `id = ${q(F.foodA1v)}`, expect: "some" }, // verified foods are shared with the coach's clients
      { actor: "coachA", where: `id = ${q(F.foodA1)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.foodB)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.foodA)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.foodA1v)}`, expect: "none" },
      { actor: "b1", where: `id = ${q(F.foodA1v)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.foodA)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.foodA)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.foods (owner_coach_id, created_by, name, kcal, verified) values (${q(F.coachA)}, ${q(F.a1)}, 'Self verified', 100, true)`, note: "clients cannot create verified foods" },
      { actor: "a1", sql: `insert into public.foods (owner_coach_id, created_by, name, kcal) values (${q(F.coachB)}, ${q(F.a1)}, 'Wrong coach', 100)`, note: "clients can only add foods to their own coach's network" },
      { actor: "a1", sql: `insert into public.foods (owner_coach_id, created_by, name, kcal) values (${q(F.coachA)}, ${q(F.a2)}, 'Forged author', 100)`, note: "cannot create a food as someone else" },
      { actor: "a1", sql: `update public.foods set verified = true where id = ${q(F.foodA1)}`, note: "clients cannot verify their own food" },
      { actor: "a1", sql: `update public.foods set kcal = 1 where id = ${q(F.foodA)}`, note: "clients cannot edit the coach's foods" },
      { actor: "a1", sql: `update public.foods set kcal = 1 where id = ${q(F.foodA1v)}`, note: "a verified food is locked for its author" },
      { actor: "a1", sql: `delete from public.foods where id = ${q(F.foodA1v)}`, note: "cannot delete a verified food" },
      { actor: "a2", sql: `update public.foods set kcal = 1 where id = ${q(F.foodA1)}`, note: "another client cannot edit it" },
      { actor: "coachA", sql: `update public.foods set owner_coach_id = ${q(F.coachB)} where id = ${q(F.foodA)}`, note: "ownership is immutable" },
      { actor: "coachA", sql: `update public.foods set source = 'client' where id = ${q(F.foodA)}`, note: "source is immutable" },
      { actor: "coachA", sql: `insert into public.foods (owner_coach_id, created_by, name, kcal) values (${q(F.coachB)}, ${q(F.coachA)}, 'Planted', 100)`, note: "coach cannot add foods to another coach" },
      { actor: "coachB", sql: `update public.foods set verified = true where id = ${q(F.foodA1)}`, note: "another coach cannot verify" },
      { actor: "stranger", sql: `insert into public.foods (owner_coach_id, created_by, name, kcal) values (${q(F.coachA)}, ${q(F.stranger)}, 'Nope', 100)`, note: "no profile, no foods" },
      { actor: "coachA", sql: `insert into public.foods (owner_coach_id, created_by, name, kcal, barcode) values (${q(F.coachA)}, ${q(F.coachA)}, 'Bad barcode', 100, 'abc')`, note: "barcodes are digits only" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.foods (owner_coach_id, created_by, name, kcal, protein_g) values (${q(F.coachA)}, ${q(F.a1)}, 'My smoothie', 220, 25)`, note: "client adds an unverified food" },
      { actor: "a1", sql: `update public.foods set kcal = 260 where id = ${q(F.foodA1)}`, note: "client edits their own unverified food" },
      { actor: "a1", sql: `delete from public.foods where id = ${q(F.foodA1)}`, note: "client deletes their own unverified food" },
      { actor: "coachA", sql: `update public.foods set verified = true where id = ${q(F.foodA1)}`, note: "coach verifies a client's food" },
      { actor: "coachA", sql: `insert into public.foods (owner_coach_id, created_by, name, kcal, barcode, verified) values (${q(F.coachA)}, ${q(F.coachA)}, 'Coach shake', 180, '9300633000001', true)`, note: "coach adds a verified food" },
      { actor: "coachA", sql: `delete from public.foods where id = ${q(F.foodA)}`, note: "coach deletes a food" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  recipes: {
    cls: "P3",
    reads: [
      { actor: "coachA", where: `id = ${q(F.recipeA)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.recipeB)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.recipeA)}`, expect: "none" },
      { actor: "a1", where: `id = ${q(F.recipeA)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.recipeA)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.recipeA)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `update public.recipes set name = 'Hacked' where id = ${q(F.recipeA)}`, note: "clients cannot touch recipes" },
      { actor: "a1", sql: `insert into public.recipes (coach_id, name) values (${q(F.coachA)}, 'Client recipe')`, note: "clients cannot create recipes" },
      { actor: "coachB", sql: `delete from public.recipes where id = ${q(F.recipeA)}`, note: "another coach cannot delete" },
      { actor: "coachA", sql: `insert into public.recipes (coach_id, name) values (${q(F.coachB)}, 'Planted')`, note: "cannot create a recipe for another coach" },
      { actor: "coachA", sql: `insert into public.recipes (coach_id, name, items) values (${q(F.coachA)}, 'Bad items', '{"a":1}'::jsonb)`, note: "items must be an array" },
      { actor: "coachA", sql: `update public.recipes set coach_id = ${q(F.coachB)} where id = ${q(F.recipeA)}`, note: "recipes cannot change owner" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.recipes (coach_id, name, servings) values (${q(F.coachA)}, 'High-protein oats', 2)`, note: "coach creates a recipe" },
      { actor: "coachA", sql: `update public.recipes set name = 'Renamed', servings = 4 where id = ${q(F.recipeA)}`, note: "coach edits a recipe" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  meal_plans: {
    cls: "P2",
    reads: planScopedReads("id"),
    denied: [
      { actor: "a1", sql: `update public.meal_plans set name = 'Mine' where id = ${q(F.planA1)}`, note: "client cannot edit their meal plan" },
      { actor: "a1", sql: `delete from public.meal_plans where id = ${q(F.planA1)}`, note: "client cannot delete their meal plan" },
      { actor: "a1", sql: `insert into public.meal_plans (coach_id, client_id, is_template, name) values (${q(F.coachA)}, ${q(F.clientA1)}, false, 'Self made')`, note: "client cannot create plans" },
      { actor: "coachA", sql: `insert into public.meal_plans (coach_id, client_id, is_template, name, status) values (${q(F.coachA)}, ${q(F.clientB1)}, false, 'Plant', 'completed')`, note: "coach cannot assign to another coach's client" },
      { actor: "coachA", sql: `insert into public.meal_plans (coach_id, client_id, is_template, name) values (${q(F.coachA)}, ${q(F.clientA1)}, false, 'Second active')`, note: "only one active plan per client" },
      { actor: "coachA", sql: `update public.meal_plans set client_id = ${q(F.clientA2)} where id = ${q(F.planA1)}`, note: "a plan cannot move to another client" },
      { actor: "coachB", sql: `update public.meal_plans set name = 'Hijack' where id = ${q(F.planA1)}`, note: "another coach cannot edit" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.meal_plans set name = 'Renamed', notes = 'Eat well' where id = ${q(F.planA1)}`, note: "coach edits a client's plan" },
      { actor: "coachA", sql: `insert into public.meal_plans (coach_id, is_template, name) values (${q(F.coachA)}, true, 'New template')`, note: "coach creates a template" },
      { actor: "coachA", sql: `delete from public.meal_plans where id = ${q(F.planTemplateA)}`, note: "coach deletes a template" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  meal_plan_days: {
    cls: "P2",
    reads: planScopedReads("plan_id"),
    denied: [
      { actor: "a1", sql: `update public.meal_plan_days set name = 'Hacked' where id = ${q(F.planDayA1)}`, note: "client cannot edit plan days" },
      { actor: "a1", sql: `insert into public.meal_plan_days (plan_id, position, name) values (${q(F.planA1)}, 5, 'Extra')`, note: "client cannot add plan days" },
      { actor: "coachA", sql: `insert into public.meal_plan_days (plan_id, position, name) values (${q(F.planB1)}, 5, 'Planted')`, note: "coach cannot add days to another coach's plan" },
      { actor: "coachA", sql: `update public.meal_plan_days set plan_id = ${q(F.planTemplateA)} where id = ${q(F.planDayA1)}`, note: "a day cannot move plans" },
      { actor: "coachA", sql: `update public.meal_plan_days set meals = '"nope"'::jsonb where id = ${q(F.planDayA1)}`, note: "meals must be an array" },
      { actor: "coachB", sql: `delete from public.meal_plan_days where id = ${q(F.planDayA1)}`, note: "another coach cannot delete" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.meal_plan_days set name = 'High carb day', day_type = 'training' where id = ${q(F.planDayA1)}`, note: "coach edits a day" },
      { actor: "coachA", sql: `insert into public.meal_plan_days (plan_id, position, name, day_type) values (${q(F.planA1)}, 1, 'Rest day', 'rest')`, note: "coach adds a day" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  nutrition_targets: {
    cls: "P2",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `update public.nutrition_targets set kcal = 5000 where id = ${q(F.targetA1)}`, note: "client cannot change their own targets" },
      { actor: "a1", sql: `insert into public.nutrition_targets (client_id, day_type, kcal, protein_g, carbs_g, fat_g, effective_from) values (${q(F.clientA1)}, 'rest', 2000, 150, 200, 60, '2026-11-02')`, note: "client cannot add targets" },
      { actor: "a1", sql: `delete from public.nutrition_targets where id = ${q(F.targetA1)}`, note: "client cannot delete targets" },
      { actor: "coachA", sql: `insert into public.nutrition_targets (client_id, day_type, kcal, protein_g, carbs_g, fat_g, effective_from) values (${q(F.clientB1)}, 'rest', 2000, 150, 200, 60, '2026-11-02')`, note: "coach cannot set targets for another coach's client" },
      { actor: "coachA", sql: `update public.nutrition_targets set client_id = ${q(F.clientA2)} where id = ${q(F.targetA1)}`, note: "targets cannot move clients" },
      { actor: "coachA", sql: `insert into public.nutrition_targets (client_id, day_type, kcal, protein_g, carbs_g, fat_g, effective_from) values (${q(F.clientA1)}, 'rest', 100, 150, 200, 60, '2026-11-02')`, note: "implausible calorie targets are rejected" },
      { actor: "coachB", sql: `update public.nutrition_targets set kcal = 1500 where id = ${q(F.targetA1)}`, note: "another coach cannot edit" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.nutrition_targets (client_id, day_type, kcal, protein_g, carbs_g, fat_g, water_ml, effective_from) values (${q(F.clientA1)}, 'rest', 2300, 180, 220, 70, 3000, '2026-11-02')`, note: "coach sets rest-day targets" },
      { actor: "coachA", sql: `update public.nutrition_targets set kcal = 2700 where id = ${q(F.targetA1)}`, note: "coach adjusts targets" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  daily_logs: {
    cls: "P1",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.daily_logs (client_id, log_date, water_ml) values (${q(F.clientA2)}, '2026-11-02', 500)`, note: "cannot log for another client" },
      { actor: "a1", sql: `update public.daily_logs set water_ml = 0 where id = ${q(F.logA2)}`, note: "cannot edit another client's log" },
      { actor: "coachA", sql: `insert into public.daily_logs (client_id, log_date, water_ml) values (${q(F.clientA1)}, '2026-11-02', 500)`, note: "coach cannot log for a client" },
      { actor: "coachA", sql: `update public.daily_logs set water_ml = 9999 where id = ${q(F.logA1)}`, note: "coach is read-only" },
      { actor: "a1", sql: `insert into public.daily_logs (client_id, log_date, water_ml) values (${q(F.clientA1)}, '2026-11-02', 99999)`, note: "water is bounded" },
      { actor: "a1", sql: `update public.daily_logs set log_date = '2026-01-01' where id = ${q(F.logA1)}`, note: "the date is immutable" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.daily_logs (client_id, log_date, water_ml, day_type_override) values (${q(F.clientA1)}, '2026-11-02', 250, 'rest')`, note: "client logs water and a day type" },
      { actor: "a1", sql: `update public.daily_logs set water_ml = 2000 where id = ${q(F.logA1)}`, note: "client updates water" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  food_log_entries: {
    cls: "P1w",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.food_log_entries (client_id, log_date, meal, name, quantity, kcal) values (${q(F.clientA2)}, '2026-11-02', 'lunch', 'Fake', 100, 100)`, note: "cannot log for another client" },
      { actor: "a1", sql: `insert into public.food_log_entries (client_id, log_date, meal, name, quantity, kcal, flagged) values (${q(F.clientA1)}, '2026-11-02', 'lunch', 'Pre-flagged', 100, 100, true)`, note: "clients cannot create entries that are already flagged" },
      { actor: "a1", sql: `insert into public.food_log_entries (client_id, log_date, meal, name, quantity, kcal, coach_edited) values (${q(F.clientA1)}, '2026-11-02', 'lunch', 'Pre-edited', 100, 100, true)`, note: "clients cannot forge coach edits" },
      { actor: "a1", sql: `update public.food_log_entries set flagged = true where id = ${q(F.entryA1)}`, note: "clients cannot flag their own entries" },
      { actor: "a1", sql: `update public.food_log_entries set flag_reason = 'ok' where id = ${q(F.entryA1)}`, note: "clients cannot write flag reasons" },
      { actor: "a1", sql: `update public.food_log_entries set coach_edited = true where id = ${q(F.entryA1)}`, note: "clients cannot mark entries as coach-edited" },
      { actor: "a1", sql: `update public.food_log_entries set original_values = '{}'::jsonb where id = ${q(F.entryA1)}`, note: "clients cannot touch the audit trail" },
      { actor: "a1", sql: `update public.food_log_entries set kcal = 1 where id = ${q(F.entryA2)}`, note: "cannot edit another client's entry" },
      { actor: "a1", sql: `delete from public.food_log_entries where id = ${q(F.entryA2)}`, note: "cannot delete another client's entry" },
      { actor: "a1", sql: `update public.food_log_entries set log_date = '2026-01-01' where id = ${q(F.entryA1)}`, note: "entries cannot change date" },
      { actor: "coachA", sql: `insert into public.food_log_entries (client_id, log_date, meal, name, quantity, kcal) values (${q(F.clientA1)}, '2026-11-02', 'lunch', 'Coach added', 100, 100)`, note: "coaches cannot add diary entries" },
      { actor: "coachA", sql: `delete from public.food_log_entries where id = ${q(F.entryA1)}`, note: "coaches cannot delete diary entries" },
      { actor: "coachA", sql: `update public.food_log_entries set kcal = 1 where id = ${q(F.entryB1)}`, note: "coach cannot edit another coach's client" },
      { actor: "coachA", sql: `update public.food_log_entries set log_date = '2026-01-01' where id = ${q(F.entryA1)}`, note: "coach cannot move entries between days" },
      { actor: "coachB", sql: `update public.food_log_entries set flagged = true where id = ${q(F.entryA1)}`, note: "another coach cannot flag" },
      { actor: "a1", sql: `insert into public.food_log_entries (client_id, log_date, meal, name, quantity, kcal) values (${q(F.clientA1)}, '2026-11-02', 'lunch', 'Absurd', 100, 999999)`, note: "calories are bounded" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.food_log_entries (client_id, log_date, meal, name, quantity, unit, kcal, protein_g, carbs_g, fat_g, provider, provider_food_id) values (${q(F.clientA1)}, '2026-11-02', 'lunch', 'Banana', 1, 'piece', 105, 1.3, 27, 0.4, 'placeholder', 'banana')`, note: "client logs food" },
      { actor: "a1", sql: `update public.food_log_entries set quantity = 100, kcal = 379 where id = ${q(F.entryA1)}`, note: "client edits their entry" },
      { actor: "a1", sql: `delete from public.food_log_entries where id = ${q(F.entryA1)}`, note: "client deletes their entry" },
      { actor: "coachA", sql: `update public.food_log_entries set flagged = true, flag_reason = 'Looks like a typo' where id = ${q(F.entryA1)}`, note: "coach flags an entry" },
      { actor: "coachA", sql: `update public.food_log_entries set quantity = 40, kcal = 152 where id = ${q(F.entryA1)}`, note: "coach corrects an entry" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  favourite_foods: {
    cls: "P1",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.favourite_foods (client_id, provider, provider_food_id, name, quantity) values (${q(F.clientA2)}, 'placeholder', 'apple', 'Apple', 1)`, note: "cannot favourite for another client" },
      { actor: "a1", sql: `delete from public.favourite_foods where id = ${q(F.favA2)}`, note: "cannot delete another client's favourite" },
      { actor: "coachA", sql: `insert into public.favourite_foods (client_id, provider, provider_food_id, name, quantity) values (${q(F.clientA1)}, 'placeholder', 'apple', 'Apple', 1)`, note: "coach cannot add favourites" },
      { actor: "a1", sql: `insert into public.favourite_foods (client_id, provider, provider_food_id, name, quantity) values (${q(F.clientA1)}, 'placeholder', 'banana', 'Banana again', 1)`, note: "a food can only be a favourite once" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.favourite_foods (client_id, provider, provider_food_id, name, quantity, unit) values (${q(F.clientA1)}, 'placeholder', 'apple', 'Apple', 1, 'piece')`, note: "client favourites a food" },
      { actor: "a1", sql: `delete from public.favourite_foods where id = ${q(F.favA1)}`, note: "client removes a favourite" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  saved_meals: {
    cls: "P1",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.saved_meals (client_id, name, items) values (${q(F.clientA2)}, 'Fake', '[{"name":"x"}]'::jsonb)`, note: "cannot save meals for another client" },
      { actor: "a1", sql: `update public.saved_meals set name = 'x' where id = ${q(F.mealA2)}`, note: "cannot edit another client's saved meal" },
      { actor: "coachA", sql: `delete from public.saved_meals where id = ${q(F.mealA1)}`, note: "coach is read-only" },
      { actor: "a1", sql: `insert into public.saved_meals (client_id, name, items) values (${q(F.clientA1)}, 'Empty', '[]'::jsonb)`, note: "a saved meal needs at least one item" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.saved_meals (client_id, name, items) values (${q(F.clientA1)}, 'Post-gym', '[{"name":"Whey","quantity":1}]'::jsonb)`, note: "client saves a meal" },
      { actor: "a1", sql: `delete from public.saved_meals where id = ${q(F.mealA1)}`, note: "client deletes a saved meal" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  body_metrics: {
    cls: "P1",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.body_metrics (client_id, measured_on, weight_kg) values (${q(F.clientA2)}, '2026-11-02', 70)`, note: "cannot log for another client" },
      { actor: "a1", sql: `update public.body_metrics set weight_kg = 50 where id = ${q(F.metricA2)}`, note: "cannot edit another client's metrics" },
      { actor: "coachA", sql: `insert into public.body_metrics (client_id, measured_on, weight_kg) values (${q(F.clientA1)}, '2026-11-02', 70)`, note: "coach cannot log metrics" },
      { actor: "coachA", sql: `update public.body_metrics set weight_kg = 50 where id = ${q(F.metricA1)}`, note: "coach is read-only" },
      { actor: "a1", sql: `insert into public.body_metrics (client_id, measured_on, weight_kg) values (${q(F.clientA1)}, '2026-11-02', 5)`, note: "implausible weights are rejected" },
      { actor: "a1", sql: `insert into public.body_metrics (client_id, measured_on) values (${q(F.clientA1)}, '2026-11-02')`, note: "a row needs at least one measurement" },
      { actor: "a1", sql: `insert into public.body_metrics (client_id, measured_on, weight_kg) values (${q(F.clientA1)}, '2026-11-01', 80)`, note: "one entry per day" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.body_metrics (client_id, measured_on, weight_kg, waist_cm) values (${q(F.clientA1)}, '2026-11-02', 82.1, 84)`, note: "client logs weight and waist" },
      { actor: "a1", sql: `update public.body_metrics set weight_kg = 82.0 where id = ${q(F.metricA1)}`, note: "client corrects a weight" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  progress_photos: {
    cls: "P1",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.progress_photos (client_id, taken_on, storage_path) values (${q(F.clientA2)}, '2026-11-02', '${F.clientA2}/new.jpg')`, note: "cannot add photos for another client" },
      { actor: "a1", sql: `insert into public.progress_photos (client_id, taken_on, storage_path) values (${q(F.clientA1)}, '2026-11-02', '${F.clientA2}/sneaky.jpg')`, note: "a photo's path must be in the client's own folder" },
      { actor: "a1", sql: `delete from public.progress_photos where id = ${q(F.photoA2)}`, note: "cannot delete another client's photo" },
      { actor: "a1", sql: `update public.progress_photos set storage_path = '${F.clientA1}/other.jpg' where id = ${q(F.photoA1)}`, note: "the storage path is immutable" },
      { actor: "coachA", sql: `delete from public.progress_photos where id = ${q(F.photoA1)}`, note: "coach cannot delete photos" },
      { actor: "coachA", sql: `insert into public.progress_photos (client_id, taken_on, storage_path) values (${q(F.clientA1)}, '2026-11-02', '${F.clientA1}/coach.jpg')`, note: "coach cannot add photos" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.progress_photos (client_id, taken_on, pose, storage_path) values (${q(F.clientA1)}, '2026-11-02', 'side', '${F.clientA1}/p2.jpg')`, note: "client registers a photo" },
      { actor: "a1", sql: `delete from public.progress_photos where id = ${q(F.photoA1)}`, note: "client deletes their photo" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  habits: {
    cls: "P1w",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.habits (client_id, name, kind) values (${q(F.clientA2)}, 'Sneaky', 'steps')`, note: "cannot create habits for another client" },
      { actor: "a1", sql: `update public.habits set name = 'x' where id = ${q(F.habitA2)}`, note: "cannot edit another client's habits" },
      { actor: "coachA", sql: `insert into public.habits (client_id, name, kind) values (${q(F.clientB1)}, 'Planted', 'steps')`, note: "coach cannot add habits to another coach's client" },
      { actor: "coachB", sql: `update public.habits set name = 'x' where id = ${q(F.habitA1)}`, note: "another coach cannot edit" },
      { actor: "coachA", sql: `update public.habits set client_id = ${q(F.clientA2)} where id = ${q(F.habitA1)}`, note: "a habit cannot change owner" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.habits (client_id, name, kind, target, unit) values (${q(F.clientA1)}, 'Sleep', 'sleep_hours', 8, 'h')`, note: "coach sets up a habit" },
      { actor: "a1", sql: `insert into public.habits (client_id, name, kind) values (${q(F.clientA1)}, 'Stretch', 'custom_check')`, note: "client adds their own habit" },
      { actor: "a1", sql: `update public.habits set active = false where id = ${q(F.habitA1)}`, note: "client pauses a habit" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  habit_logs: {
    cls: "P1",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.habit_logs (habit_id, client_id, log_date, value) values (${q(F.habitA2)}, ${q(F.clientA2)}, '2026-11-02', 100)`, note: "cannot log another client's habit" },
      { actor: "a1", sql: `insert into public.habit_logs (habit_id, client_id, log_date, value) values (${q(F.habitA2)}, ${q(F.clientA1)}, '2026-11-02', 100)`, note: "a log's client must match its habit's client" },
      { actor: "coachA", sql: `insert into public.habit_logs (habit_id, client_id, log_date, value) values (${q(F.habitA1)}, ${q(F.clientA1)}, '2026-11-02', 100)`, note: "coach cannot log habits" },
      { actor: "coachA", sql: `update public.habit_logs set value = 99999 where id = ${q(F.habitLogA1)}`, note: "coach is read-only" },
      { actor: "a1", sql: `insert into public.habit_logs (habit_id, client_id, log_date, value) values (${q(F.habitA1)}, ${q(F.clientA1)}, '2026-11-01', 100)`, note: "one log per habit per day" },
      { actor: "a1", sql: `update public.habit_logs set habit_id = ${q(F.habitA2)} where id = ${q(F.habitLogA1)}`, note: "a log cannot move to another habit" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.habit_logs (habit_id, client_id, log_date, value) values (${q(F.habitA1)}, ${q(F.clientA1)}, '2026-11-02', 11000)`, note: "client logs a habit" },
      { actor: "a1", sql: `update public.habit_logs set value = 9500 where id = ${q(F.habitLogA1)}`, note: "client updates a log" },
    ],
  },
};
