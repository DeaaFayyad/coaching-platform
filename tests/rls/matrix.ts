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
};
