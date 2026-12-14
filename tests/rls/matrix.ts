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

/** "What can each person see" for the video tables, one line per person. */
function videoReads(column: string, who: Partial<Record<ActorKey, Record<string, "some" | "none">>>): ReadCase[] {
  return Object.entries(who).flatMap(([actor, rows]) => Object.entries(rows ?? {}).map(([id, expect]) => ({ actor: actor as ActorKey, where: `${column} = ${q(id)}`, expect })));
}
const videoInsert = (coach: string, client: string, kind: string, by: string) => `insert into public.video_messages (coach_id, client_id, kind, created_by) values (${q(coach)}, ${q(client)}, ${q(kind)}, ${q(by)})`;
const videoReply = (coach: string, client: string, by: string, parent: string) => `insert into public.video_messages (coach_id, client_id, kind, created_by, parent_id) values (${q(coach)}, ${q(client)}, 'client_reply', ${q(by)}, ${q(parent)})`;
const videoComment = (video: string, author: string, role: string) => `insert into public.video_comments (video_id, author_id, author_role, t_s, body) values (${q(video)}, ${q(author)}, ${q(role)}, 3, 'A note')`;

/** A table with row level security on and no policies: no signed-in person reads or writes it. */
function serviceOnly(column: string, value: string, writes: string[]): TableSpec {
  const actors: ActorKey[] = ["coachA", "a1", "stranger", "anon"];
  return {
    cls: "P6",
    reads: actors.map((actor) => ({ actor, where: `${column} = ${q(value)}`, expect: "none" as const })),
    denied: writes.flatMap((sql, i) => (["coachA", "a1"] as const).map((actor) => ({ actor, sql, note: `server only: write ${i + 1} as ${actor}` }))),
    allowed: [],
  };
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
      { actor: "a1", sql: `update public.profiles set email_summary = false where id = ${q(F.a2)}`, note: "cannot change another person's email preference" },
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
      { actor: "a1", sql: `update public.profiles set email_summary = false where id = ${q(F.a1)}`, note: "turn off my own daily summary email" },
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
      { actor: "a1", sql: `update public.invites set delivery = 'sent' where id = ${q(F.inviteA3)}`, note: "client cannot write delivery details" },
      { actor: "coachB", sql: `update public.invites set delivery = 'failed', delivery_detail = 'x' where id = ${q(F.inviteA3)}`, note: "another coach cannot write delivery details" },
      { actor: "coachA", sql: `update public.invites set delivery = 'delivered' where id = ${q(F.inviteA3)}`, note: "delivery must be one of the known states" },
      { actor: "coachA", sql: `update public.invites set delivery_detail = ${q("x".repeat(81))} where id = ${q(F.inviteA3)}`, note: "delivery detail is short" },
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
      { actor: "coachA", sql: `update public.invites set delivery = 'failed', delivery_detail = 'rate_limit_exceeded', delivered_at = now() where id = ${q(F.inviteA3)}`, note: "coach records how their invite was delivered" },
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

  // ------------------------------------------------------------------------------------------
  check_in_forms: {
    cls: "P3",
    reads: [
      { actor: "coachA", where: `id = ${q(F.formA)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.formB)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.formA)}`, expect: "none" },
      { actor: "a1", where: `id = ${q(F.formA)}`, expect: "none" }, // clients see a frozen copy on their check-in, never the form
      { actor: "stranger", where: `id = ${q(F.formA)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.formA)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `update public.check_in_forms set name = 'Hacked' where id = ${q(F.formA)}`, note: "clients cannot edit forms" },
      { actor: "a1", sql: `insert into public.check_in_forms (coach_id, name) values (${q(F.coachA)}, 'Client form')`, note: "clients cannot create forms" },
      { actor: "coachB", sql: `update public.check_in_forms set name = 'Hijack' where id = ${q(F.formA)}`, note: "another coach cannot edit" },
      { actor: "coachB", sql: `delete from public.check_in_forms where id = ${q(F.formA)}`, note: "another coach cannot delete" },
      { actor: "coachA", sql: `insert into public.check_in_forms (coach_id, name) values (${q(F.coachB)}, 'Planted')`, note: "cannot create a form for another coach" },
      { actor: "coachA", sql: `update public.check_in_forms set coach_id = ${q(F.coachB)} where id = ${q(F.formA)}`, note: "forms cannot change owner" },
      { actor: "coachA", sql: `insert into public.check_in_forms (coach_id, name, is_default) values (${q(F.coachA)}, 'Second default', true)`, note: "only one default form per coach" },
      { actor: "coachA", sql: `insert into public.check_in_forms (coach_id, name, questions) values (${q(F.coachA)}, 'Bad', '{"a":1}'::jsonb)`, note: "questions must be an array" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.check_in_forms (coach_id, name, questions) values (${q(F.coachA)}, 'Fortnightly', '[{"id":"q1","type":"text","label":"How are you?"}]')`, note: "coach creates a form" },
      { actor: "coachA", sql: `update public.check_in_forms set name = 'Renamed', description = 'New text' where id = ${q(F.formA)}`, note: "coach edits a form" },
      { actor: "coachA", sql: `delete from public.check_in_forms where id = ${q(F.formA)}`, note: "coach deletes a form" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  check_in_schedules: {
    cls: "P2",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `update public.check_in_schedules set weekday = 3 where id = ${q(F.schedA1)}`, note: "client cannot change their check-in schedule" },
      { actor: "a1", sql: `delete from public.check_in_schedules where id = ${q(F.schedA1)}`, note: "client cannot delete their schedule" },
      { actor: "a1", sql: `insert into public.check_in_schedules (client_id, form_id, weekday) values (${q(F.clientA1)}, ${q(F.formA)}, 2)`, note: "client cannot create schedules" },
      { actor: "coachA", sql: `insert into public.check_in_schedules (client_id, form_id, weekday) values (${q(F.clientB1)}, ${q(F.formA)}, 2)`, note: "coach cannot schedule another coach's client" },
      { actor: "coachA", sql: `insert into public.check_in_schedules (client_id, form_id, weekday) values (${q(F.clientA3)}, ${q(F.formB)}, 2)`, note: "a schedule cannot use another coach's form" },
      { actor: "coachA", sql: `update public.check_in_schedules set form_id = ${q(F.formB)} where id = ${q(F.schedA1)}`, note: "cannot switch a schedule to another coach's form" },
      { actor: "coachA", sql: `insert into public.check_in_schedules (client_id, form_id, weekday) values (${q(F.clientA3)}, ${q(F.formA)}, 9)`, note: "weekday must be 0-6" },
      { actor: "coachA", sql: `update public.check_in_schedules set client_id = ${q(F.clientA2)} where id = ${q(F.schedA1)}`, note: "a schedule cannot move clients" },
      { actor: "coachB", sql: `update public.check_in_schedules set weekday = 4 where id = ${q(F.schedA1)}`, note: "another coach cannot edit" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.check_in_schedules set weekday = 4, active = false where id = ${q(F.schedA1)}`, note: "coach changes the schedule" },
      { actor: "coachA", sql: `insert into public.check_in_schedules (client_id, form_id, weekday) values (${q(F.clientA3)}, ${q(F.formA)}, 6)`, note: "coach schedules a client with their own form" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  check_ins: {
    cls: "SPECIAL",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.check_ins (client_id, coach_id, due_on, form_snapshot) values (${q(F.clientA1)}, ${q(F.coachA)}, current_date + 3, '{"questions":[]}')`, note: "clients cannot create check-ins" },
      { actor: "a1", sql: `update public.check_ins set state = 'missed' where id = ${q(F.ciA1p)}`, note: "client cannot mark their check-in missed" },
      { actor: "a1", sql: `update public.check_ins set state = 'submitted', submitted_at = now(), review_status = 'reviewed' where id = ${q(F.ciA1p)}`, note: "client cannot submit it as already reviewed" },
      { actor: "a1", sql: `update public.check_ins set form_snapshot = '{"questions":[]}' where id = ${q(F.ciA1p)}`, note: "client cannot rewrite the questions" },
      { actor: "a1", sql: `update public.check_ins set due_on = current_date + 30 where id = ${q(F.ciA1p)}`, note: "client cannot move the due date" },
      { actor: "a1", sql: `update public.check_ins set state = 'submitted', submitted_at = now(), review_status = 'new' where id = ${q(F.ciB1p)}`, note: "client cannot submit another client's check-in" },
      { actor: "a1", sql: `delete from public.check_ins where id = ${q(F.ciA1p)}`, note: "client cannot delete check-ins" },
      { actor: "coachA", sql: `update public.check_ins set state = 'pending', review_status = null, submitted_at = null where id = ${q(F.ciA1s)}`, note: "coach cannot reopen a submitted check-in" },
      { actor: "coachA", sql: `update public.check_ins set form_snapshot = '{"questions":[]}' where id = ${q(F.ciA1s)}`, note: "coach cannot rewrite what was asked" },
      { actor: "coachA", sql: `update public.check_ins set client_id = ${q(F.clientA2)} where id = ${q(F.ciA1s)}`, note: "a check-in cannot move clients" },
      { actor: "coachA", sql: `delete from public.check_ins where id = ${q(F.ciA1s)}`, note: "a submitted check-in cannot be deleted" },
      { actor: "coachA", sql: `insert into public.check_ins (client_id, coach_id, due_on, form_snapshot) values (${q(F.clientB1)}, ${q(F.coachA)}, current_date + 3, '{"questions":[]}')`, note: "coach cannot create for another coach's client" },
      { actor: "coachA", sql: `insert into public.check_ins (client_id, coach_id, due_on, form_snapshot) values (${q(F.clientA2)}, ${q(F.coachB)}, current_date + 3, '{"questions":[]}')`, note: "coach cannot attribute a check-in to another coach" },
      { actor: "coachA", sql: `insert into public.check_ins (client_id, coach_id, due_on, state, form_snapshot) values (${q(F.clientA2)}, ${q(F.coachA)}, current_date + 3, 'submitted', '{"questions":[]}')`, note: "a check-in cannot be created already submitted" },
      { actor: "coachB", sql: `update public.check_ins set review_status = 'reviewed' where id = ${q(F.ciA1s)}`, note: "another coach cannot review" },
    ],
    allowed: [
      { actor: "a1", sql: `update public.check_ins set state = 'submitted', submitted_at = now(), review_status = 'new' where id = ${q(F.ciA1p)}`, note: "client submits their pending check-in" },
      { actor: "coachA", sql: `update public.check_ins set review_status = 'reviewed' where id = ${q(F.ciA1s)}`, note: "coach reviews a check-in" },
      { actor: "coachA", sql: `update public.check_ins set review_status = 'needs_follow_up' where id = ${q(F.ciA2s)}`, note: "coach marks it needs follow-up" },
      { actor: "coachA", sql: `insert into public.check_ins (client_id, coach_id, due_on, form_snapshot) values (${q(F.clientA2)}, ${q(F.coachA)}, current_date + 3, '{"questions":[]}')`, note: "coach sends an ad hoc check-in" },
      { actor: "coachA", sql: `delete from public.check_ins where id = ${q(F.ciA1p)}`, note: "coach cancels a pending check-in" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  // A coach's private notes. These once sat in a column of check_ins, which the client could read (D-104).
  check_in_notes: {
    cls: "P3",
    reads: clientScopedReads("client_id", false),
    denied: [
      { actor: "a1", sql: `update public.check_in_notes set notes = 'mine' where check_in_id = ${q(F.ciA1s)}`, note: "a client cannot edit the coach's notes" },
      { actor: "a1", sql: `insert into public.check_in_notes (check_in_id, client_id, coach_id, notes) values (${q(F.ciA1p)}, ${q(F.clientA1)}, ${q(F.coachA)}, 'planted')`, note: "a client cannot write notes on their own check-in" },
      { actor: "a1", sql: `delete from public.check_in_notes where check_in_id = ${q(F.ciA1s)}`, note: "a client cannot delete the coach's notes" },
      { actor: "coachA", sql: `insert into public.check_in_notes (check_in_id, client_id, coach_id, notes) values (${q(F.ciB1p)}, ${q(F.clientB1)}, ${q(F.coachA)}, 'x')`, note: "a coach cannot note another coach's client's check-in" },
      { actor: "coachA", sql: `insert into public.check_in_notes (check_in_id, client_id, coach_id, notes) values (${q(F.ciA1p)}, ${q(F.clientA1)}, ${q(F.coachB)}, 'x')`, note: "a note cannot be attributed to another coach" },
      { actor: "coachA", sql: `update public.check_in_notes set coach_id = ${q(F.coachB)} where check_in_id = ${q(F.ciA1s)}`, note: "a note cannot change owner" },
      { actor: "coachA", sql: `update public.check_in_notes set check_in_id = ${q(F.ciA1p)} where check_in_id = ${q(F.ciA1s)}`, note: "a note cannot move to another check-in" },
      { actor: "coachA", sql: `update public.check_in_notes set notes = repeat('x', 4001) where check_in_id = ${q(F.ciA1s)}`, note: "notes are length-limited" },
      { actor: "coachB", sql: `update public.check_in_notes set notes = 'hijack' where check_in_id = ${q(F.ciA1s)}`, note: "another coach cannot edit" },
      { actor: "coachB", sql: `delete from public.check_in_notes where check_in_id = ${q(F.ciA1s)}`, note: "another coach cannot delete" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.check_in_notes set notes = 'Great week' where check_in_id = ${q(F.ciA1s)}`, note: "coach edits their note" },
      { actor: "coachA", sql: `insert into public.check_in_notes (check_in_id, client_id, coach_id, notes) values (${q(F.ciA1p)}, ${q(F.clientA1)}, ${q(F.coachA)}, 'Pending one')`, note: "coach adds a note" },
      { actor: "coachA", sql: `delete from public.check_in_notes where check_in_id = ${q(F.ciA2s)}`, note: "coach deletes a note" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  check_in_answers: {
    cls: "P1",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.check_in_answers (check_in_id, client_id, question_id, question_label, question_type, value_number) values (${q(F.ciA1s)}, ${q(F.clientA1)}, 'q_weight', 'Weight', 'number', 80)`, note: "cannot add answers after submitting" },
      { actor: "a1", sql: `insert into public.check_in_answers (check_in_id, client_id, question_id, question_label, question_type, value_number) values (${q(F.ciA2s)}, ${q(F.clientA2)}, 'q_weight', 'Weight', 'number', 80)`, note: "cannot answer for another client" },
      { actor: "a1", sql: `insert into public.check_in_answers (check_in_id, client_id, question_id, question_label, question_type, value_number) values (${q(F.ciA2s)}, ${q(F.clientA1)}, 'q_weight', 'Weight', 'number', 80)`, note: "an answer's client must match its check-in's client" },
      { actor: "a1", sql: `insert into public.check_in_answers (check_in_id, client_id, question_id, question_label, question_type, value_number, value_text) values (${q(F.ciA1p)}, ${q(F.clientA1)}, 'q_weight', 'Weight', 'number', 80, 'also text')`, note: "an answer holds exactly one value" },
      { actor: "a1", sql: `update public.check_in_answers set value_number = 10 where id = ${q(F.ansA1p)}`, note: "answers are replaced, never edited in place" },
      { actor: "a1", sql: `delete from public.check_in_answers where id = ${q(F.ansA1)}`, note: "answers on a submitted check-in cannot be deleted" },
      { actor: "a1", sql: `delete from public.check_in_answers where id = ${q(F.ansA2)}`, note: "cannot delete another client's answers" },
      { actor: "coachA", sql: `insert into public.check_in_answers (check_in_id, client_id, question_id, question_label, question_type, value_number) values (${q(F.ciA1p)}, ${q(F.clientA1)}, 'q_weight', 'Weight', 'number', 80)`, note: "coach cannot answer for a client" },
      { actor: "coachA", sql: `update public.check_in_answers set value_number = 10 where id = ${q(F.ansA1)}`, note: "coach cannot edit answers" },
      { actor: "coachA", sql: `delete from public.check_in_answers where id = ${q(F.ansA1)}`, note: "coach cannot delete answers" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.check_in_answers (check_in_id, client_id, question_id, question_label, question_type, value_number) values (${q(F.ciA1p)}, ${q(F.clientA1)}, 'q_energy', 'Energy', 'scale', 7)`, note: "client answers a pending check-in" },
      { actor: "a1", sql: `delete from public.check_in_answers where id = ${q(F.ansA1p)}`, note: "client clears an answer before submitting" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  attention_flags: {
    cls: "P3",
    reads: clientScopedReads("client_id", false), // clients never see that they were flagged
    denied: [
      { actor: "a1", sql: `update public.attention_flags set status = 'resolved' where id = ${q(F.flagA1)}`, note: "client cannot resolve their own flag" },
      { actor: "a1", sql: `delete from public.attention_flags where id = ${q(F.flagA1)}`, note: "client cannot delete a flag about themselves" },
      { actor: "a1", sql: `insert into public.attention_flags (coach_id, client_id, source_type, source_id, category) values (${q(F.coachA)}, ${q(F.clientA1)}, 'message', ${q(F.msgA1c)}, 'other')`, note: "client cannot create flags" },
      { actor: "coachA", sql: `insert into public.attention_flags (coach_id, client_id, source_type, source_id, category) values (${q(F.coachB)}, ${q(F.clientB1)}, 'message', ${q(F.msgB1)}, 'other')`, note: "coach cannot flag another coach's client" },
      { actor: "coachA", sql: `update public.attention_flags set category = 'self_harm' where id = ${q(F.flagA1)}`, note: "the category a flag was raised for is immutable" },
      { actor: "coachA", sql: `update public.attention_flags set client_id = ${q(F.clientA2)} where id = ${q(F.flagA1)}`, note: "a flag cannot move clients" },
      { actor: "coachA", sql: `update public.attention_flags set detected_by = 'llm' where id = ${q(F.flagA1)}`, note: "who detected it is immutable" },
      { actor: "coachB", sql: `update public.attention_flags set status = 'resolved' where id = ${q(F.flagA1)}`, note: "another coach cannot resolve" },
      { actor: "coachA", sql: `insert into public.attention_flags (coach_id, client_id, source_type, source_id, category) values (${q(F.coachA)}, ${q(F.clientA1)}, 'forum', ${q(F.msgA1c)}, 'other')`, note: "source type is constrained" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.attention_flags set status = 'resolved', resolved_at = now() where id = ${q(F.flagA1)}`, note: "coach resolves a flag" },
      { actor: "coachA", sql: `insert into public.attention_flags (coach_id, client_id, source_type, source_id, category, detected_by) values (${q(F.coachA)}, ${q(F.clientA1)}, 'message', ${q(F.msgA1c)}, 'other', 'rules')`, note: "coach raises a flag by hand" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  threads: {
    cls: "SPECIAL",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `update public.threads set last_message_at = null where id = ${q(F.thrA1)}`, note: "participants cannot edit threads" },
      { actor: "coachA", sql: `update public.threads set client_id = ${q(F.clientA3)} where id = ${q(F.thrA1)}`, note: "a thread cannot move clients" },
      { actor: "a1", sql: `delete from public.threads where id = ${q(F.thrA1)}`, note: "client cannot delete a thread" },
      { actor: "coachA", sql: `delete from public.threads where id = ${q(F.thrA1)}`, note: "coach cannot delete a thread" },
      { actor: "a1", sql: `insert into public.threads (coach_id, client_id) values (${q(F.coachA)}, ${q(F.clientA3)})`, note: "a client cannot open a thread for someone else" },
      { actor: "coachB", sql: `insert into public.threads (coach_id, client_id) values (${q(F.coachB)}, ${q(F.clientA3)})`, note: "a coach cannot open a thread with another coach's client" },
      { actor: "coachA", sql: `insert into public.threads (coach_id, client_id) values (${q(F.coachB)}, ${q(F.clientA3)})`, note: "a thread cannot be attributed to another coach" },
      { actor: "stranger", sql: `insert into public.threads (coach_id, client_id) values (${q(F.coachA)}, ${q(F.clientA3)})`, note: "no profile, no thread" },
    ],
    allowed: [{ actor: "coachA", sql: `insert into public.threads (coach_id, client_id) values (${q(F.coachA)}, ${q(F.clientA3)})`, note: "coach opens a thread with their client" }],
  },

  // ------------------------------------------------------------------------------------------
  messages: {
    cls: "SPECIAL",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.messages (thread_id, client_id, sender_id, sender_role, body) values (${q(F.thrA2)}, ${q(F.clientA2)}, ${q(F.a1)}, 'client', 'sneaky')`, note: "client cannot post into another client's thread" },
      { actor: "a1", sql: `insert into public.messages (thread_id, client_id, sender_id, sender_role, body) values (${q(F.thrA1)}, ${q(F.clientA1)}, ${q(F.a1)}, 'coach', 'pretending')`, note: "client cannot send as the coach" },
      { actor: "a1", sql: `insert into public.messages (thread_id, client_id, sender_id, sender_role, body) values (${q(F.thrA1)}, ${q(F.clientA1)}, ${q(F.coachA)}, 'client', 'forged sender')`, note: "sender must be the signed-in user" },
      { actor: "a1", sql: `insert into public.messages (thread_id, client_id, sender_id, sender_role, body, draft_source) values (${q(F.thrA1)}, ${q(F.clientA1)}, ${q(F.a1)}, 'client', 'x', 'ai_unedited')`, note: "only coaches have AI drafts" },
      { actor: "a1", sql: `insert into public.messages (thread_id, client_id, sender_id, sender_role, body, read_at) values (${q(F.thrA1)}, ${q(F.clientA1)}, ${q(F.a1)}, 'client', 'x', now())`, note: "cannot send a message pre-marked as read" },
      { actor: "a1", sql: `insert into public.messages (thread_id, client_id, sender_id, sender_role, body, attachment_path) values (${q(F.thrA1)}, ${q(F.clientA1)}, ${q(F.a1)}, 'client', 'x', '${F.clientA2}/m.jpg')`, note: "attachment must live in the conversation's own folder" },
      { actor: "a1", sql: `insert into public.messages (thread_id, client_id, sender_id, sender_role, body) values (${q(F.thrA1)}, ${q(F.clientA1)}, ${q(F.a1)}, 'client', '')`, note: "a message needs text or an attachment" },
      { actor: "a1", sql: `insert into public.messages (thread_id, client_id, sender_id, sender_role, body) values (${q(F.thrB1)}, ${q(F.clientA1)}, ${q(F.a1)}, 'client', 'wrong thread')`, note: "a message's client must match its thread's client" },
      { actor: "a1", sql: `update public.messages set body = 'rewritten' where id = ${q(F.msgA1c)}`, note: "messages cannot be edited" },
      { actor: "a1", sql: `update public.messages set read_at = now() where id = ${q(F.msgA1c)}`, note: "the sender cannot mark their own message read" },
      { actor: "a1", sql: `update public.messages set read_at = now() where id = ${q(F.msgA2)}`, note: "cannot mark another client's message read" },
      { actor: "coachA", sql: `update public.messages set body = 'rewritten' where id = ${q(F.msgA1k)}`, note: "a coach cannot edit their sent message" },
      { actor: "coachA", sql: `update public.messages set read_at = now() where id = ${q(F.msgA1k)}`, note: "the coach cannot mark their own message read" },
      { actor: "coachA", sql: `insert into public.messages (thread_id, client_id, sender_id, sender_role, body) values (${q(F.thrB1)}, ${q(F.clientB1)}, ${q(F.coachA)}, 'coach', 'into B')`, note: "coach cannot post into another coach's thread" },
      { actor: "a1", sql: `delete from public.messages where id = ${q(F.msgA1c)}`, note: "messages cannot be deleted by the sender" },
      { actor: "coachA", sql: `delete from public.messages where id = ${q(F.msgA1c)}`, note: "messages cannot be deleted by the coach" },
      { actor: "coachB", sql: `update public.messages set read_at = now() where id = ${q(F.msgA1c)}`, note: "another coach cannot touch it" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.messages (thread_id, client_id, sender_id, sender_role, body) values (${q(F.thrA1)}, ${q(F.clientA1)}, ${q(F.a1)}, 'client', 'Thanks!')`, note: "client sends a message" },
      { actor: "a1", sql: `insert into public.messages (thread_id, client_id, sender_id, sender_role, body, attachment_path) values (${q(F.thrA1)}, ${q(F.clientA1)}, ${q(F.a1)}, 'client', '', '${F.clientA1}/photo.jpg')`, note: "client sends an image only" },
      { actor: "coachA", sql: `insert into public.messages (thread_id, client_id, sender_id, sender_role, body, draft_source) values (${q(F.thrA1)}, ${q(F.clientA1)}, ${q(F.coachA)}, 'coach', 'Nice work', 'ai_edited')`, note: "coach sends a message, recording that an AI draft was edited" },
      { actor: "a1", sql: `update public.messages set read_at = now() where id = ${q(F.msgA1k)}`, note: "client marks the coach's message read" },
      { actor: "coachA", sql: `update public.messages set read_at = now() where id = ${q(F.msgA1c)}`, note: "coach marks the client's message read" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  notifications: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `id = ${q(F.notifCoachA)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.notifA1)}`, expect: "none" }, // a coach never sees a client's notifications
      { actor: "a1", where: `id = ${q(F.notifA1)}`, expect: "some" },
      { actor: "a1", where: `id = ${q(F.notifCoachA)}`, expect: "none" },
      { actor: "a2", where: `id = ${q(F.notifA1)}`, expect: "none" },
      { actor: "b1", where: `id = ${q(F.notifA1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.notifCoachA)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.notifA1)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.notifA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.notifications (recipient_id, type, title) values (${q(F.coachA)}, 'spam', 'Hello')`, note: "clients cannot notify their coach (the server does)" },
      { actor: "coachA", sql: `insert into public.notifications (recipient_id, type, title) values (${q(F.a1)}, 'spam', 'Hello')`, note: "coaches cannot insert notifications either" },
      { actor: "a1", sql: `insert into public.notifications (recipient_id, type, title) values (${q(F.a1)}, 'self', 'To me')`, note: "nor can users notify themselves" },
      { actor: "a1", sql: `update public.notifications set title = 'Rewritten' where id = ${q(F.notifA1)}`, note: "notifications can only be marked read" },
      { actor: "a1", sql: `update public.notifications set recipient_id = ${q(F.coachA)} where id = ${q(F.notifA1)}`, note: "a notification cannot be re-addressed" },
      { actor: "a1", sql: `update public.notifications set read_at = now() where id = ${q(F.notifCoachA)}`, note: "cannot mark someone else's notification read" },
      { actor: "coachB", sql: `delete from public.notifications where id = ${q(F.notifCoachA)}`, note: "cannot delete someone else's notification" },
    ],
    allowed: [
      { actor: "a1", sql: `update public.notifications set read_at = now() where id = ${q(F.notifA1)}`, note: "client marks a notification read" },
      { actor: "coachA", sql: `update public.notifications set read_at = now() where id = ${q(F.notifCoachA)}`, note: "coach marks a notification read" },
      { actor: "a1", sql: `delete from public.notifications where id = ${q(F.notifA1)}`, note: "user dismisses a notification" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  risk_scores: {
    cls: "P3",
    reads: clientScopedReads("client_id", false), // a client never sees their own risk score
    denied: [
      { actor: "a1", sql: `update public.risk_scores set score = 0, level = 'low' where id = ${q(F.riskA1)}`, note: "client cannot edit their own risk score" },
      { actor: "a1", sql: `insert into public.risk_scores (client_id, coach_id, scored_on, score, level, config_version) values (${q(F.clientA1)}, ${q(F.coachA)}, current_date - 1, 0, 'low', 'x')`, note: "client cannot write risk scores" },
      { actor: "a1", sql: `delete from public.risk_scores where id = ${q(F.riskA1)}`, note: "client cannot delete risk scores" },
      { actor: "coachA", sql: `insert into public.risk_scores (client_id, coach_id, scored_on, score, level, config_version) values (${q(F.clientB1)}, ${q(F.coachA)}, current_date - 1, 0, 'low', 'x')`, note: "coach cannot score another coach's client" },
      { actor: "coachA", sql: `insert into public.risk_scores (client_id, coach_id, scored_on, score, level, config_version) values (${q(F.clientA1)}, ${q(F.coachA)}, current_date - 1, 250, 'low', 'x')`, note: "score is bounded 0-100" },
      { actor: "coachA", sql: `update public.risk_scores set client_id = ${q(F.clientA2)} where id = ${q(F.riskA1)}`, note: "a score cannot move clients" },
      { actor: "coachB", sql: `update public.risk_scores set score = 0 where id = ${q(F.riskA2)}`, note: "another coach cannot edit" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.risk_scores (client_id, coach_id, scored_on, score, level, config_version) values (${q(F.clientA1)}, ${q(F.coachA)}, current_date - 1, 35, 'medium', 'v1')`, note: "a rescore for a new day is recorded" },
      { actor: "coachA", sql: `update public.risk_scores set score = 30, level = 'medium', reason = 'Recalculated' where id = ${q(F.riskA1)}`, note: "today's score can be recalculated" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  // Service-role only: no end-user policy exists, so every actor is locked out and nothing is "allowed".
  job_runs: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `id = ${q(F.jobRun)}`, expect: "none" },
      { actor: "a1", where: `id = ${q(F.jobRun)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.jobRun)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.jobRun)}`, expect: "none" },
    ],
    denied: [
      { actor: "coachA", sql: `insert into public.job_runs (job) values ('daily')`, note: "coaches cannot write the job log" },
      { actor: "a1", sql: `update public.job_runs set status = 'failed' where id = ${q(F.jobRun)}`, note: "clients cannot edit the job log" },
      { actor: "coachA", sql: `delete from public.job_runs where id = ${q(F.jobRun)}`, note: "coaches cannot clear the job log" },
    ],
    allowed: [],
  },

  // ------------------------------------------------------------------------------------------
  coach_settings: {
    cls: "P3",
    reads: [
      { actor: "coachA", where: `coach_id = ${q(F.coachA)}`, expect: "some" },
      { actor: "coachA", where: `coach_id = ${q(F.coachB)}`, expect: "none" },
      { actor: "coachB", where: `coach_id = ${q(F.coachB)}`, expect: "some" },
      { actor: "coachB", where: `coach_id = ${q(F.coachA)}`, expect: "none" },
      { actor: "a1", where: `coach_id = ${q(F.coachA)}`, expect: "none" }, // clients cannot see how their coach uses AI
      { actor: "stranger", where: `coach_id = ${q(F.coachA)}`, expect: "none" },
      { actor: "anon", where: `coach_id = ${q(F.coachA)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `update public.coach_settings set ai_enabled = false where coach_id = ${q(F.coachA)}`, note: "a client cannot change their coach's settings" },
      { actor: "coachA", sql: `update public.coach_settings set digests_enabled = false where coach_id = ${q(F.coachB)}`, note: "a coach cannot change another coach's settings" },
      { actor: "coachA", sql: `update public.coach_settings set ai_enabled = true where coach_id = ${q(F.coachA)}`, note: "AI cannot be switched on without the disclosure being acknowledged" },
      { actor: "coachA", sql: `update public.coach_settings set max_requests_per_hour = 0 where coach_id = ${q(F.coachA)}`, note: "limits must be positive" },
      { actor: "coachA", sql: `update public.coach_settings set max_requests_per_hour = 100000 where coach_id = ${q(F.coachA)}`, note: "limits are bounded" },
      { actor: "coachA", sql: `update public.coach_settings set monthly_token_budget = 5 where coach_id = ${q(F.coachA)}`, note: "the token budget has a floor" },
      { actor: "coachB", sql: `update public.coach_settings set ai_disclosed_at = null where coach_id = ${q(F.coachB)}`, note: "cannot withdraw the disclosure while AI is on" },
      { actor: "coachA", sql: `update public.coach_settings set coach_id = ${q(F.coachB)} where coach_id = ${q(F.coachA)}`, note: "settings cannot be reassigned" },
      { actor: "coachA", sql: `insert into public.coach_settings (coach_id) values (${q(F.coachB)})`, note: "cannot create settings for another coach" },
      { actor: "a1", sql: `insert into public.coach_settings (coach_id) values (${q(F.a1)})`, note: "a client cannot create coach settings" },
      { actor: "coachA", sql: `delete from public.coach_settings where coach_id = ${q(F.coachA)}`, note: "settings cannot be deleted through the API" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.coach_settings set ai_enabled = true, ai_disclosed_at = now() where coach_id = ${q(F.coachA)}`, note: "coach turns AI on after acknowledging the disclosure" },
      { actor: "coachA", sql: `update public.coach_settings set max_requests_per_hour = 10, max_requests_per_day = 50, monthly_token_budget = 500000 where coach_id = ${q(F.coachA)}`, note: "coach tightens their limits" },
      { actor: "coachB", sql: `update public.coach_settings set ai_enabled = false, digests_enabled = false where coach_id = ${q(F.coachB)}`, note: "coach turns AI off" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  ai_insights: {
    cls: "P3",
    reads: [
      { actor: "coachA", where: `id = ${q(F.insA1)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.insAsk)}`, expect: "some" }, // coach-level, no client
      { actor: "coachA", where: `id = ${q(F.insB1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.insA1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.insAsk)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.insB1)}`, expect: "some" },
      { actor: "a1", where: `id = ${q(F.insA1)}`, expect: "none" }, // a client never sees what the AI said about them
      { actor: "b1", where: `id = ${q(F.insB1)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.insA1)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.insA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.ai_insights (coach_id, client_id, kind, subject_key, input_hash, model, prompt_version, content) values (${q(F.coachA)}, ${q(F.clientA1)}, 'checkin_brief', 'x', '${"e".repeat(64)}', 'm', 'v', '{}')`, note: "a client cannot write AI insights" },
      { actor: "a1", sql: `update public.ai_insights set feedback = -1 where id = ${q(F.insA1)}`, note: "a client cannot rate (or even see) an insight" },
      { actor: "coachA", sql: `update public.ai_insights set content = '{"headline":"Rewritten"}' where id = ${q(F.insA1)}`, note: "an AI output can only be rated, not edited" },
      { actor: "coachA", sql: `update public.ai_insights set model = 'other' where id = ${q(F.insA1)}`, note: "the model that produced it is fixed" },
      { actor: "coachA", sql: `update public.ai_insights set client_id = ${q(F.clientA2)} where id = ${q(F.insA1)}`, note: "an insight cannot move to another client" },
      { actor: "coachA", sql: `update public.ai_insights set feedback = 5 where id = ${q(F.insA1)}`, note: "feedback is thumbs up or down only" },
      { actor: "coachB", sql: `update public.ai_insights set feedback = 1 where id = ${q(F.insA1)}`, note: "another coach cannot rate it" },
      { actor: "coachB", sql: `delete from public.ai_insights where id = ${q(F.insA1)}`, note: "another coach cannot delete it" },
      { actor: "coachA", sql: `insert into public.ai_insights (coach_id, client_id, kind, subject_key, input_hash, model, prompt_version, content) values (${q(F.coachA)}, ${q(F.clientB1)}, 'checkin_brief', 'x', '${"f".repeat(64)}', 'm', 'v', '{}')`, note: "cannot attach an insight to another coach's client" },
      { actor: "coachA", sql: `insert into public.ai_insights (coach_id, client_id, kind, subject_key, input_hash, model, prompt_version, content) values (${q(F.coachB)}, null, 'ask_answer', 'x', '${"9".repeat(64)}', 'm', 'v', '{}')`, note: "cannot write an insight as another coach" },
      { actor: "coachA", sql: `insert into public.ai_insights (coach_id, client_id, kind, subject_key, input_hash, model, prompt_version, content) values (${q(F.coachA)}, null, 'ask_answer', 'x', 'not-a-hash', 'm', 'v', '{}')`, note: "the cache key must be a sha-256 hex digest" },
      { actor: "coachA", sql: `insert into public.ai_insights (coach_id, client_id, kind, subject_key, input_hash, model, prompt_version, content) values (${q(F.coachA)}, null, 'ask_answer', 'x', '${"d".repeat(64)}', 'm', 'v', '{}')`, note: "the same input is never stored twice (it is a cache hit instead)" },
      { actor: "coachA", sql: `insert into public.ai_insights (coach_id, client_id, kind, subject_key, input_hash, model, prompt_version, content) values (${q(F.coachA)}, null, 'ask_answer', 'x', '${"8".repeat(64)}', 'm', 'v', '[1]')`, note: "content must be a JSON object" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.ai_insights set feedback = 1 where id = ${q(F.insA1)}`, note: "coach gives a thumbs up" },
      { actor: "coachA", sql: `update public.ai_insights set feedback = -1 where id = ${q(F.insAsk)}`, note: "coach gives a thumbs down to an answer" },
      { actor: "coachA", sql: `insert into public.ai_insights (coach_id, client_id, kind, subject_key, input_hash, model, prompt_version, content) values (${q(F.coachA)}, ${q(F.clientA1)}, 'reply_draft', 'reply:x', '${"7".repeat(64)}', 'm', 'v', '{"draft":"Nice work"}')`, note: "an output for one of the coach's own clients is stored" },
      { actor: "coachA", sql: `delete from public.ai_insights where id = ${q(F.insA2)}`, note: "coach deletes an AI output" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  // Written only by the server (service role): the coach can read their own usage, nothing else.
  ai_usage: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `id = ${q(F.usageA)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.usageB)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.usageA)}`, expect: "none" },
      { actor: "a1", where: `id = ${q(F.usageA)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.usageA)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.usageA)}`, expect: "none" },
    ],
    denied: [
      { actor: "coachA", sql: `insert into public.ai_usage (coach_id, feature, model, outcome) values (${q(F.coachA)}, 'ask', 'm', 'ok')`, note: "a coach cannot write their own usage log" },
      { actor: "coachA", sql: `update public.ai_usage set input_tokens = 0, output_tokens = 0 where id = ${q(F.usageA)}`, note: "a coach cannot rewrite their usage to dodge a limit" },
      { actor: "coachA", sql: `delete from public.ai_usage where id = ${q(F.usageA)}`, note: "a coach cannot clear their usage" },
      { actor: "a1", sql: `insert into public.ai_usage (coach_id, feature, model, outcome) values (${q(F.coachA)}, 'ask', 'm', 'ok')`, note: "a client cannot write usage" },
      { actor: "coachB", sql: `delete from public.ai_usage where id = ${q(F.usageA)}`, note: "another coach cannot clear it either" },
    ],
    allowed: [],
  },

  // ------------------------------------------------------------------------------------------
  weekly_digests: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `id = ${q(F.digA1)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.digA1d)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.digB1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.digA1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.digB1)}`, expect: "some" },
      { actor: "a1", where: `id = ${q(F.digA1)}`, expect: "some" }, // their own APPROVED digest
      { actor: "a1", where: `id = ${q(F.digA1d)}`, expect: "none" }, // a draft is invisible to the client it is about
      { actor: "a2", where: `id = ${q(F.digA2)}`, expect: "none" }, // even their own draft
      { actor: "a2", where: `id = ${q(F.digA1)}`, expect: "none" }, // another client's approved digest
      { actor: "b1", where: `id = ${q(F.digB1)}`, expect: "some" },
      { actor: "b1", where: `id = ${q(F.digA1)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.digA1)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.digA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `update public.weekly_digests set headline = 'Mine' where id = ${q(F.digA1)}`, note: "a client cannot edit their digest" },
      { actor: "a1", sql: `update public.weekly_digests set status = 'approved' where id = ${q(F.digA1d)}`, note: "a client cannot approve a draft (and cannot even see it)" },
      { actor: "a1", sql: `delete from public.weekly_digests where id = ${q(F.digA1)}`, note: "a client cannot delete a digest" },
      { actor: "a1", sql: `insert into public.weekly_digests (coach_id, client_id, week_start) values (${q(F.coachA)}, ${q(F.clientA1)}, '2026-10-12')`, note: "a client cannot create a digest" },
      { actor: "coachA", sql: `insert into public.weekly_digests (coach_id, client_id, week_start, status, approved_at) values (${q(F.coachA)}, ${q(F.clientA2)}, '2026-10-19', 'approved', now())`, note: "a digest cannot be created already approved" },
      { actor: "coachA", sql: `insert into public.weekly_digests (coach_id, client_id, week_start) values (${q(F.coachA)}, ${q(F.clientB1)}, '2026-10-19')`, note: "cannot write a digest for another coach's client" },
      { actor: "coachA", sql: `insert into public.weekly_digests (coach_id, client_id, week_start) values (${q(F.coachB)}, ${q(F.clientA2)}, '2026-10-19')`, note: "cannot attribute a digest to another coach" },
      { actor: "coachA", sql: `insert into public.weekly_digests (coach_id, client_id, week_start) values (${q(F.coachA)}, ${q(F.clientA2)}, '2026-10-20')`, note: "a digest's week starts on a Monday" },
      { actor: "coachA", sql: `insert into public.weekly_digests (coach_id, client_id, week_start) values (${q(F.coachA)}, ${q(F.clientA1)}, '2026-10-26')`, note: "one digest per client per week" },
      { actor: "coachA", sql: `update public.weekly_digests set stats = '{"sessions":99}' where id = ${q(F.digA1d)}`, note: "the stats block is computed by code and can't be edited" },
      { actor: "coachA", sql: `update public.weekly_digests set ai_assisted = true where id = ${q(F.digA1d)}`, note: "provenance cannot be rewritten" },
      { actor: "coachA", sql: `update public.weekly_digests set client_id = ${q(F.clientA2)} where id = ${q(F.digA1d)}`, note: "a digest cannot move clients" },
      { actor: "coachA", sql: `update public.weekly_digests set week_start = '2026-10-12' where id = ${q(F.digA1d)}`, note: "a digest cannot move weeks" },
      { actor: "coachA", sql: `update public.weekly_digests set approved_at = now(), approved_by = ${q(F.coachB)} where id = ${q(F.digA1d)}`, note: "approval is stamped by the database, not supplied" },
      { actor: "coachA", sql: `update public.weekly_digests set headline = 'Changed after release' where id = ${q(F.digA1)}`, note: "an approved digest's words cannot change under the client" },
      { actor: "coachA", sql: `update public.weekly_digests set status = 'draft' where id = ${q(F.digA1)}`, note: "an approved digest cannot go back to a draft" },
      { actor: "coachA", sql: `delete from public.weekly_digests where id = ${q(F.digA1)}`, note: "an approved digest cannot be deleted (discard it instead)" },
      { actor: "coachB", sql: `update public.weekly_digests set headline = 'Hijack' where id = ${q(F.digA1d)}`, note: "another coach cannot edit" },
      { actor: "coachB", sql: `update public.weekly_digests set status = 'approved' where id = ${q(F.digA2)}`, note: "another coach cannot approve" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.weekly_digests set headline = 'Edited by coach', wins = '["Hit every session"]', focus = '["Sleep"]' where id = ${q(F.digA1d)}`, note: "coach edits a draft's words" },
      { actor: "coachA", sql: `update public.weekly_digests set status = 'approved' where id = ${q(F.digA2)}`, note: "coach approves a draft" },
      { actor: "coachA", sql: `update public.weekly_digests set status = 'discarded' where id = ${q(F.digA1d)}`, note: "coach discards a draft" },
      { actor: "coachA", sql: `update public.weekly_digests set status = 'discarded' where id = ${q(F.digA1)}`, note: "coach retracts an approved digest" },
      { actor: "coachA", sql: `update public.weekly_digests set feedback = 1 where id = ${q(F.digA1d)}`, note: "coach rates the AI's wording" },
      { actor: "coachA", sql: `insert into public.weekly_digests (coach_id, client_id, week_start, stats) values (${q(F.coachA)}, ${q(F.clientA2)}, '2026-10-19', '{"sessions":2}')`, note: "coach creates a draft" },
      { actor: "coachA", sql: `delete from public.weekly_digests where id = ${q(F.digA2)}`, note: "coach deletes a draft" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  // Progress hub
  hub_preferences: {
    cls: "SPECIAL",
    reads: [
      { actor: "a1", where: `client_id = ${q(F.clientA1)}`, expect: "some" },
      { actor: "coachA", where: `client_id = ${q(F.clientA1)}`, expect: "some" },
      { actor: "a2", where: `client_id = ${q(F.clientA1)}`, expect: "none" },
      { actor: "b1", where: `client_id = ${q(F.clientA1)}`, expect: "none" },
      { actor: "coachB", where: `client_id = ${q(F.clientA1)}`, expect: "none" },
      { actor: "stranger", where: `client_id = ${q(F.clientA1)}`, expect: "none" },
      { actor: "anon", where: `client_id = ${q(F.clientA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `update public.hub_preferences set main_goal = 'Hijack' where client_id = ${q(F.clientB1)}`, note: "cannot change another client's preferences" },
      { actor: "coachB", sql: `update public.hub_preferences set main_goal = 'Hijack' where client_id = ${q(F.clientA1)}`, note: "another coach cannot change them" },
      { actor: "a2", sql: `insert into public.hub_preferences (client_id) values (${q(F.clientA1)})`, note: "cannot create preferences for someone else" },
      { actor: "a1", sql: `delete from public.hub_preferences where client_id = ${q(F.clientA1)}`, note: "preferences are not deletable by users" },
      { actor: "a1", sql: `update public.hub_preferences set headline_metrics = array['strength','consistency','body','nutrition']::text[] where client_id = ${q(F.clientA1)}`, note: "three headline metrics at most" },
      { actor: "a1", sql: `update public.hub_preferences set headline_metrics = array['weight']::text[] where client_id = ${q(F.clientA1)}`, note: "only the known metrics" },
      { actor: "a1", sql: `update public.hub_preferences set client_id = ${q(F.clientA2)} where client_id = ${q(F.clientA1)}`, note: "preferences cannot move to another client" },
    ],
    allowed: [
      { actor: "a1", sql: `update public.hub_preferences set main_goal = 'Squat 100 kg', headline_metrics = array['strength','body','habits']::text[] where client_id = ${q(F.clientA1)}`, note: "the client chooses their own goal and metrics" },
      { actor: "coachA", sql: `update public.hub_preferences set headline_metrics = array['consistency']::text[] where client_id = ${q(F.clientA1)}`, note: "the coach can set defaults and override" },
      { actor: "a1", sql: `update public.hub_preferences set quick_log_time = '20:15', quick_log_nudges = false where client_id = ${q(F.clientA1)}`, note: "the client sets their own reminder time" },
      { actor: "a2", sql: `insert into public.hub_preferences (client_id, main_goal) values (${q(F.clientA2)}, 'Feel stronger')`, note: "a client sets up their own preferences" },
    ],
  },

  milestones: {
    cls: "SPECIAL",
    reads: [
      { actor: "a1", where: `id = ${q(F.milA1)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.milA1)}`, expect: "some" },
      { actor: "a2", where: `id = ${q(F.milA1)}`, expect: "none" },
      { actor: "b1", where: `id = ${q(F.milA1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.milA1)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.milA1)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.milA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.milestones (client_id, key, kind, title, achieved_on) values (${q(F.clientA1)}, 'pr:fake', 'pr', 'New PR: invented', current_date)`, note: "a client cannot award themselves a milestone" },
      { actor: "coachA", sql: `insert into public.milestones (client_id, key, kind, title, achieved_on) values (${q(F.clientA1)}, 'pr:fake', 'pr', 'New PR: invented', current_date)`, note: "nor can a coach: milestones are found by code" },
      { actor: "a1", sql: `update public.milestones set title = 'Your 1000th workout' where id = ${q(F.milA1)}`, note: "a milestone's content is fixed" },
      { actor: "a1", sql: `update public.milestones set celebrated_at = now() where id = ${q(F.milA1)}`, note: "only the coach can mark it celebrated" },
      { actor: "coachA", sql: `update public.milestones set seen_at = now() where id = ${q(F.milA1)}`, note: "only the client can mark it seen" },
      { actor: "coachA", sql: `update public.milestones set achieved_on = current_date where id = ${q(F.milA1)}`, note: "its date is fixed" },
      { actor: "coachB", sql: `update public.milestones set celebrated_at = now() where id = ${q(F.milA1)}`, note: "another coach cannot celebrate it" },
      { actor: "a1", sql: `delete from public.milestones where id = ${q(F.milA1)}`, note: "a milestone cannot be deleted by the client" },
      { actor: "coachA", sql: `delete from public.milestones where id = ${q(F.milA1)}`, note: "nor by the coach" },
    ],
    allowed: [
      { actor: "a1", sql: `update public.milestones set seen_at = now() where id = ${q(F.milA1)}`, note: "the client marks it seen" },
      { actor: "coachA", sql: `update public.milestones set celebrated_at = now() where id = ${q(F.milA1)}`, note: "the coach marks it celebrated" },
    ],
  },

  hub_notes: {
    cls: "SPECIAL",
    reads: [
      { actor: "a1", where: `id = ${q(F.noteA1)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.noteA1)}`, expect: "some" },
      { actor: "a2", where: `id = ${q(F.noteA1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.noteA1)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.noteA1)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.noteA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.hub_notes (client_id, coach_id, body) values (${q(F.clientA1)}, ${q(F.coachA)}, 'I wrote this')`, note: "a client cannot write the coach's note" },
      { actor: "coachA", sql: `insert into public.hub_notes (client_id, coach_id, body) values (${q(F.clientB1)}, ${q(F.coachA)}, 'Not my client')`, note: "cannot write to another coach's client" },
      { actor: "coachA", sql: `insert into public.hub_notes (client_id, coach_id, body) values (${q(F.clientA1)}, ${q(F.coachB)}, 'Not me')`, note: "cannot attribute a note to another coach" },
      { actor: "coachA", sql: `insert into public.hub_notes (client_id, coach_id, body) values (${q(F.clientA1)}, ${q(F.coachA)}, ${q("x".repeat(281))})`, note: "a note is short" },
      { actor: "a1", sql: `delete from public.hub_notes where id = ${q(F.noteA1)}`, note: "a client cannot delete the coach's note" },
      { actor: "coachB", sql: `delete from public.hub_notes where id = ${q(F.noteA1)}`, note: "another coach cannot either" },
      { actor: "coachA", sql: `update public.hub_notes set body = 'Edited' where id = ${q(F.noteA1)}`, note: "notes are replaced, not edited" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.hub_notes (client_id, coach_id, body, milestone_key) values (${q(F.clientA1)}, ${q(F.coachA)}, 'Brilliant 10th session!', 'sessions:10')`, note: "the coach pins a note" },
      { actor: "coachA", sql: `delete from public.hub_notes where id = ${q(F.noteA1)}`, note: "the coach removes their note" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  // Honest check-ins (see tests/rls/honest.test.ts for the release rule itself)
  quick_logs: {
    cls: "SPECIAL",
    reads: [
      { actor: "a1", where: `id = ${q(F.qlA1)}`, expect: "some" },
      { actor: "a1", where: `id = ${q(F.qlA1p)}`, expect: "some" }, // my own private one
      { actor: "coachA", where: `id = ${q(F.qlA1)}`, expect: "some" }, // shared and released
      { actor: "coachA", where: `id = ${q(F.qlA1p)}`, expect: "none" }, // "Just for me": never
      { actor: "coachA", where: `id = ${q(F.qlA2)}`, expect: "none" }, // shared but still sealed
      { actor: "a2", where: `id = ${q(F.qlA2)}`, expect: "some" },
      { actor: "a2", where: `id = ${q(F.qlA1)}`, expect: "none" },
      { actor: "b1", where: `id = ${q(F.qlA1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.qlA1)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.qlA1)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.qlA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "coachA", sql: `insert into public.quick_logs (client_id, log_date, training) values (${q(F.clientA1)}, current_date, 'on_plan')`, note: "a coach cannot write a client's quick log" },
      { actor: "coachA", sql: `update public.quick_logs set note = 'Edited' where id = ${q(F.qlA1)}`, note: "a coach cannot edit one" },
      { actor: "coachA", sql: `delete from public.quick_logs where id = ${q(F.qlA1)}`, note: "or delete one" },
      { actor: "a1", sql: `insert into public.quick_logs (client_id, log_date, training) values (${q(F.clientA2)}, current_date, 'on_plan')`, note: "cannot log for someone else" },
      { actor: "a1", sql: `update public.quick_logs set note = 'Rewritten after the coach could read it' where id = ${q(F.qlA1)}`, note: "a released entry is a record: it can't be rewritten" },
      { actor: "a1", sql: `delete from public.quick_logs where id = ${q(F.qlA1)}`, note: "or deleted, once the coach could have read it" },
      { actor: "a1", sql: `insert into public.quick_logs (client_id, log_date, training) values (${q(F.clientA1)}, current_date - 2, 'on_plan')`, note: "one quick log per day" },
      { actor: "a1", sql: `insert into public.quick_logs (client_id, log_date) values (${q(F.clientA1)}, current_date)`, note: "a quick log needs at least one answer" },
      { actor: "a1", sql: `insert into public.quick_logs (client_id, log_date, training, reasons) values (${q(F.clientA1)}, current_date, 'off', array['laziness']::text[])`, note: "reasons come from the fixed list" },
      { actor: "a1", sql: `insert into public.quick_logs (client_id, log_date, training) values (${q(F.clientA1)}, current_date, 'terrible')`, note: "states come from the fixed list" },
      { actor: "a1", sql: `update public.quick_logs set client_id = ${q(F.clientA2)} where id = ${q(F.qlA1p)}`, note: "an entry cannot move to another client" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.quick_logs (client_id, log_date, training, nutrition, reasons, note) values (${q(F.clientA1)}, current_date, 'off', 'off', array['stress','social_event']::text[], 'Dinner out')`, note: "log an off day, with reasons" },
      { actor: "a1", sql: `update public.quick_logs set note = 'Changed my mind about this', visibility = 'coach' where id = ${q(F.qlA1p)}`, note: "a private entry can be edited, and shared later" },
      { actor: "a2", sql: `update public.quick_logs set note = 'Edited while still sealed' where id = ${q(F.qlA2)}`, note: "a sealed entry can still be edited" },
      { actor: "a2", sql: `delete from public.quick_logs where id = ${q(F.qlA2)}`, note: "or deleted, while sealed" },
    ],
  },

  journal_entries: {
    cls: "SPECIAL",
    reads: [
      { actor: "a1", where: `id = ${q(F.jrA1)}`, expect: "some" },
      { actor: "a1", where: `id = ${q(F.jrA1p)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.jrA1)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.jrA1p)}`, expect: "none" },
      { actor: "coachA", where: `id = ${q(F.jrA2)}`, expect: "none" },
      { actor: "a2", where: `id = ${q(F.jrA2)}`, expect: "some" },
      { actor: "a2", where: `id = ${q(F.jrA1)}`, expect: "none" },
      { actor: "b1", where: `id = ${q(F.jrA1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.jrA1)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.jrA1)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.jrA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "coachA", sql: `insert into public.journal_entries (client_id, body) values (${q(F.clientA1)}, 'Written by the coach')`, note: "a coach cannot write in a client's journal" },
      { actor: "coachA", sql: `update public.journal_entries set body = 'Edited' where id = ${q(F.jrA1)}`, note: "or edit it" },
      { actor: "coachA", sql: `delete from public.journal_entries where id = ${q(F.jrA1)}`, note: "or delete it" },
      { actor: "a1", sql: `insert into public.journal_entries (client_id, body) values (${q(F.clientA2)}, 'Not mine')`, note: "cannot write in someone else's journal" },
      { actor: "a1", sql: `update public.journal_entries set body = 'Rewritten after the coach read it' where id = ${q(F.jrA1)}`, note: "a released entry cannot be rewritten" },
      { actor: "a1", sql: `delete from public.journal_entries where id = ${q(F.jrA1)}`, note: "or deleted" },
      { actor: "a1", sql: `insert into public.journal_entries (client_id, body) values (${q(F.clientA1)}, '')`, note: "an entry needs words" },
      { actor: "a1", sql: `insert into public.journal_entries (client_id, body) values (${q(F.clientA1)}, ${q("x".repeat(4001))})`, note: "an entry has a length limit" },
      { actor: "a1", sql: `insert into public.journal_entries (client_id, body, visibility) values (${q(F.clientA1)}, 'x', 'everyone')`, note: "visibility is coach or private" },
      { actor: "a1", sql: `insert into public.journal_entries (client_id, body, themes) values (${q(F.clientA1)}, 'x', array['gossip']::text[])`, note: "themes come from the fixed list" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.journal_entries (client_id, body, visibility) values (${q(F.clientA1)}, 'Felt strong today', 'coach')`, note: "write a note for my coach" },
      { actor: "a1", sql: `insert into public.journal_entries (client_id, body, visibility) values (${q(F.clientA1)}, 'Just for me', 'private')`, note: "write one just for me" },
      { actor: "a1", sql: `update public.journal_entries set body = 'Edited my private note' where id = ${q(F.jrA1p)}`, note: "edit a private entry" },
      { actor: "a1", sql: `delete from public.journal_entries where id = ${q(F.jrA1p)}`, note: "delete a private entry" },
      { actor: "a2", sql: `update public.journal_entries set body = 'Edited while sealed' where id = ${q(F.jrA2)}`, note: "edit a sealed entry" },
    ],
  },

  recaps: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `id = ${q(F.recapA1r)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.recapA1d)}`, expect: "some" },
      { actor: "coachB", where: `id = ${q(F.recapA1r)}`, expect: "none" },
      { actor: "a1", where: `id = ${q(F.recapA1r)}`, expect: "some" }, // released
      { actor: "a1", where: `id = ${q(F.recapA1d)}`, expect: "none" }, // a draft is never visible to the client
      { actor: "a2", where: `id = ${q(F.recapA1r)}`, expect: "none" },
      { actor: "b1", where: `id = ${q(F.recapB1)}`, expect: "some" },
      { actor: "stranger", where: `id = ${q(F.recapA1r)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.recapA1r)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `update public.recaps set caption = 'Mine' where id = ${q(F.recapA1r)}`, note: "a client cannot edit a recap" },
      { actor: "a1", sql: `update public.recaps set status = 'released' where id = ${q(F.recapA1d)}`, note: "a client cannot release a draft (and cannot see it)" },
      { actor: "a1", sql: `insert into public.recaps (client_id, coach_id, day_number, period_start, period_end) values (${q(F.clientA1)}, ${q(F.coachA)}, 90, current_date - 90, current_date)`, note: "a client cannot create a recap" },
      { actor: "a1", sql: `delete from public.recaps where id = ${q(F.recapA1r)}`, note: "or delete one" },
      { actor: "coachA", sql: `insert into public.recaps (client_id, coach_id, day_number, period_start, period_end, status, released_at) values (${q(F.clientA2)}, ${q(F.coachA)}, 30, current_date - 30, current_date, 'released', now())`, note: "a recap cannot be created already released" },
      { actor: "coachA", sql: `insert into public.recaps (client_id, coach_id, day_number, period_start, period_end) values (${q(F.clientB1)}, ${q(F.coachA)}, 60, current_date - 60, current_date)`, note: "cannot write a recap for another coach's client" },
      { actor: "coachA", sql: `insert into public.recaps (client_id, coach_id, day_number, period_start, period_end) values (${q(F.clientA2)}, ${q(F.coachB)}, 60, current_date - 60, current_date)`, note: "cannot attribute a recap to another coach" },
      { actor: "coachA", sql: `insert into public.recaps (client_id, coach_id, day_number, period_start, period_end) values (${q(F.clientA2)}, ${q(F.coachA)}, 45, current_date - 45, current_date)`, note: "recaps are at multiples of 30 days" },
      { actor: "coachA", sql: `insert into public.recaps (client_id, coach_id, day_number, period_start, period_end) values (${q(F.clientA1)}, ${q(F.coachA)}, 30, current_date - 30, current_date)`, note: "one recap per client per milestone day" },
      { actor: "coachA", sql: `update public.recaps set stats = '{"sessions":99}' where id = ${q(F.recapA1d)}`, note: "the numbers are computed by code" },
      { actor: "coachA", sql: `update public.recaps set caption = 'Changed after release' where id = ${q(F.recapA1r)}`, note: "a released recap's words cannot change under the client" },
      { actor: "coachA", sql: `update public.recaps set status = 'draft' where id = ${q(F.recapA1r)}`, note: "a released recap cannot go back to a draft" },
      { actor: "coachA", sql: `delete from public.recaps where id = ${q(F.recapA1r)}`, note: "a released recap cannot be deleted (discard it)" },
      { actor: "coachB", sql: `update public.recaps set status = 'released' where id = ${q(F.recapA1d)}`, note: "another coach cannot release it" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.recaps set caption = 'A strong two months' where id = ${q(F.recapA1d)}`, note: "the coach edits a draft's words" },
      { actor: "coachA", sql: `update public.recaps set status = 'released' where id = ${q(F.recapA1d)}`, note: "the coach releases a draft (stamped by the database)" },
      { actor: "coachA", sql: `update public.recaps set status = 'discarded' where id = ${q(F.recapA1r)}`, note: "the coach retracts a released recap" },
      { actor: "coachA", sql: `insert into public.recaps (client_id, coach_id, day_number, period_start, period_end, stats) values (${q(F.clientA2)}, ${q(F.coachA)}, 30, current_date - 30, current_date, '{"sessions":8}')`, note: "a recap is created as a draft" },
      { actor: "coachA", sql: `delete from public.recaps where id = ${q(F.recapA1d)}`, note: "the coach deletes a draft" },
    ],
  },

  recap_shares: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `id = ${q(F.shareA1)}`, expect: "some" }, // the coach can count shares
      { actor: "a1", where: `id = ${q(F.shareA1)}`, expect: "some" },
      { actor: "a2", where: `id = ${q(F.shareA1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.shareA1)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.shareA1)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.shareA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.recap_shares (recap_id, client_id) values (${q(F.recapA1d)}, ${q(F.clientA1)})`, note: "cannot share a draft" },
      { actor: "a1", sql: `insert into public.recap_shares (recap_id, client_id) values (${q(F.recapB1)}, ${q(F.clientA1)})`, note: "cannot share someone else's recap" },
      { actor: "a1", sql: `insert into public.recap_shares (recap_id, client_id) values (${q(F.recapA1r)}, ${q(F.clientA2)})`, note: "cannot record a share for another client" },
      { actor: "coachA", sql: `insert into public.recap_shares (recap_id, client_id) values (${q(F.recapA1r)}, ${q(F.clientA1)})`, note: "a coach cannot record shares" },
      { actor: "a1", sql: `update public.recap_shares set created_at = now() - interval '1 year' where id = ${q(F.shareA1)}`, note: "shares are a log, not editable" },
      { actor: "a1", sql: `delete from public.recap_shares where id = ${q(F.shareA1)}`, note: "or deletable" },
    ],
    allowed: [{ actor: "a1", sql: `insert into public.recap_shares (recap_id, client_id) values (${q(F.recapA1r)}, ${q(F.clientA1)})`, note: "a client records sharing a released recap" }],
  },

  analytics_events: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `id = ${q(F.evA1)}`, expect: "some" },
      { actor: "a1", where: `id = ${q(F.evA1)}`, expect: "none" }, // events are for the coach's engagement view, not shown back to people
      { actor: "coachB", where: `id = ${q(F.evA1)}`, expect: "none" },
      { actor: "a2", where: `id = ${q(F.evA1)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.evA1)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.evA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.analytics_events (user_id, client_id, name) values (${q(F.coachA)}, ${q(F.clientA1)}, 'hub_viewed')`, note: "cannot record an event as someone else" },
      { actor: "a1", sql: `insert into public.analytics_events (client_id, name) values (${q(F.clientA2)}, 'hub_viewed')`, note: "cannot record an event about another client" },
      { actor: "coachA", sql: `insert into public.analytics_events (client_id, name) values (${q(F.clientB1)}, 'coach_congrats_sent')`, note: "a coach cannot record events about another coach's client" },
      { actor: "a1", sql: `insert into public.analytics_events (client_id, name) values (${q(F.clientA1)}, 'read_the_diary')`, note: "event names are a fixed list" },
      { actor: "a1", sql: `insert into public.analytics_events (client_id, name, props) values (${q(F.clientA1)}, 'hub_viewed', ${q(JSON.stringify({ note: "x".repeat(500) }))}::jsonb)`, note: "details stay small, so free text can't be stored" },
      { actor: "a1", sql: `update public.analytics_events set name = 'recap_shared' where id = ${q(F.evA1)}`, note: "events are never edited" },
      { actor: "coachA", sql: `delete from public.analytics_events where id = ${q(F.evA1)}`, note: "or deleted" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.analytics_events (client_id, name, props) values (${q(F.clientA1)}, 'quick_log_completed', '{"off_day":true}'::jsonb)`, note: "a client records their own event" },
      { actor: "coachA", sql: `insert into public.analytics_events (client_id, name) values (${q(F.clientA1)}, 'coach_congrats_sent')`, note: "a coach records an event about their own client" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  exercise_import_map: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `source = 'free-exercise-db'`, expect: "none" },
      { actor: "a1", where: `source = 'free-exercise-db'`, expect: "none" },
      { actor: "stranger", where: `source = 'free-exercise-db'`, expect: "none" },
      { actor: "anon", where: `source = 'free-exercise-db'`, expect: "none" },
    ],
    denied: [
      { actor: "coachA", sql: `insert into public.exercise_import_map (source, external_id, exercise_id) values ('free-exercise-db', 'Planted', ${q(F.exA)})`, note: "import bookkeeping is the server's alone" },
      { actor: "a1", sql: `delete from public.exercise_import_map where external_id = 'Test_Global_Move'`, note: "and cannot be cleared by a client" },
    ],
    allowed: [],
  },

  // ------------------------------------------------------------------------------------------
  exercise_favourites: {
    cls: "SPECIAL",
    reads: [
      { actor: "a1", where: `profile_id = ${q(F.a1)}`, expect: "some" },
      { actor: "a1", where: `profile_id = ${q(F.coachA)}`, expect: "none" },
      { actor: "coachA", where: `profile_id = ${q(F.coachA)}`, expect: "some" },
      { actor: "coachA", where: `profile_id = ${q(F.a1)}`, expect: "none" }, // a coach does not see what a client starred
      { actor: "coachB", where: `profile_id = ${q(F.coachA)}`, expect: "none" },
      { actor: "stranger", where: `profile_id = ${q(F.a1)}`, expect: "none" },
      { actor: "anon", where: `profile_id = ${q(F.a1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.exercise_favourites (profile_id, exercise_id) values (${q(F.a2)}, ${q(F.exGlobal)})`, note: "cannot star on someone else's behalf" },
      { actor: "a1", sql: `insert into public.exercise_favourites (profile_id, exercise_id) values (${q(F.a1)}, ${q(F.exB)})`, note: "cannot star an exercise they cannot see" },
      { actor: "a2", sql: `delete from public.exercise_favourites where profile_id = ${q(F.a1)}`, note: "cannot remove another person's stars" },
      { actor: "stranger", sql: `insert into public.exercise_favourites (profile_id, exercise_id) values (${q(F.stranger)}, ${q(F.exGlobal)})`, note: "no profile, no stars" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.exercise_favourites (profile_id, exercise_id) values (${q(F.a1)}, ${q(F.exA)})`, note: "a client stars their coach's exercise" },
      { actor: "coachA", sql: `delete from public.exercise_favourites where profile_id = ${q(F.coachA)} and exercise_id = ${q(F.exGlobal)}`, note: "a coach un-stars" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  exercise_coach_notes: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `coach_id = ${q(F.coachA)}`, expect: "some" },
      { actor: "a1", where: `coach_id = ${q(F.coachA)}`, expect: "some" }, // their coach's cues
      { actor: "a2", where: `coach_id = ${q(F.coachA)}`, expect: "some" },
      { actor: "b1", where: `coach_id = ${q(F.coachA)}`, expect: "none" },
      { actor: "coachB", where: `coach_id = ${q(F.coachA)}`, expect: "none" },
      { actor: "stranger", where: `coach_id = ${q(F.coachA)}`, expect: "none" },
      { actor: "anon", where: `coach_id = ${q(F.coachA)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.exercise_coach_notes (coach_id, exercise_id, cues) values (${q(F.coachA)}, ${q(F.exA)}, 'Client wrote this')`, note: "a client cannot write their coach's cues" },
      { actor: "a1", sql: `update public.exercise_coach_notes set cues = 'changed' where coach_id = ${q(F.coachA)}`, note: "or edit them" },
      { actor: "coachB", sql: `insert into public.exercise_coach_notes (coach_id, exercise_id, cues) values (${q(F.coachA)}, ${q(F.exGlobal)}, 'Planted')`, note: "a coach cannot write another coach's cues" },
      { actor: "coachA", sql: `insert into public.exercise_coach_notes (coach_id, exercise_id, cues) values (${q(F.coachA)}, ${q(F.exB)}, 'x')`, note: "cannot annotate an exercise they cannot see" },
      { actor: "coachA", sql: `insert into public.exercise_coach_notes (coach_id, exercise_id, cues, video_url) values (${q(F.coachA)}, ${q(F.exA)}, '', 'http://example.com/v')`, note: "video links must be https" },
      { actor: "coachA", sql: `update public.exercise_coach_notes set exercise_id = ${q(F.exA)} where coach_id = ${q(F.coachA)} and exercise_id = ${q(F.exGlobal)}`, note: "a note cannot be moved to another exercise" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.exercise_coach_notes (coach_id, exercise_id, cues, video_url) values (${q(F.coachA)}, ${q(F.exA)}, 'Drive the elbows back', 'https://vimeo.com/123')`, note: "a coach adds cues and a video link to an exercise" },
      { actor: "coachA", sql: `update public.exercise_coach_notes set cues = 'Brace, then lower' where coach_id = ${q(F.coachA)} and exercise_id = ${q(F.exGlobal)}`, note: "and edits them" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  exercise_requests: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `id = ${q(F.exReqA)}`, expect: "some" },
      { actor: "coachB", where: `id = ${q(F.exReqA)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.exReqB)}`, expect: "some" },
      { actor: "a1", where: `id = ${q(F.exReqA)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.exReqA)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.exReqA)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.exercise_requests (coach_id, name) values (${q(F.coachA)}, 'Client asks')`, note: "only coaches ask for exercises" },
      { actor: "coachA", sql: `insert into public.exercise_requests (coach_id, name) values (${q(F.coachB)}, 'On behalf of B')`, note: "not on behalf of another coach" },
      { actor: "coachA", sql: `insert into public.exercise_requests (coach_id, name, status) values (${q(F.coachA)}, 'Self-approved', 'done')`, note: "a coach cannot mark their own request done" },
      { actor: "coachA", sql: `update public.exercise_requests set status = 'done' where id = ${q(F.exReqA)}`, note: "only the platform resolves requests" },
      { actor: "coachB", sql: `delete from public.exercise_requests where id = ${q(F.exReqA)}`, note: "cannot withdraw another coach's request" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.exercise_requests (coach_id, name, note) values (${q(F.coachA)}, 'Sissy Squat', 'A client asked for it')`, note: "a coach asks for an exercise to be added" },
      { actor: "coachA", sql: `delete from public.exercise_requests where id = ${q(F.exReqA)}`, note: "and withdraws an open request" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  workout_exercise_notes: {
    cls: "P1",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.workout_exercise_notes (session_id, client_id, exercise_id, note) values (${q(F.sessA2)}, ${q(F.clientA2)}, ${q(F.exGlobal)}, 'planted')`, note: "cannot write notes into another client's session" },
      { actor: "coachA", sql: `update public.workout_exercise_notes set note = 'edited' where client_id = ${q(F.clientA1)}`, note: "a coach reads notes but cannot change them" },
      { actor: "coachA", sql: `delete from public.workout_exercise_notes where client_id = ${q(F.clientA1)}`, note: "or delete them" },
      { actor: "a1", sql: `insert into public.workout_exercise_notes (session_id, client_id, exercise_id, note) values (${q(F.sessA1)}, ${q(F.clientA1)}, ${q(F.exA)}, ${q("x".repeat(501))})`, note: "a note stays short" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.workout_exercise_notes (session_id, client_id, exercise_id, note, skipped) values (${q(F.sessA1)}, ${q(F.clientA1)}, ${q(F.exA)}, 'Skipped: busy gym', true)`, note: "a client notes and skips an exercise" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  session_media: {
    cls: "SPECIAL",
    reads: [
      { actor: "a1", where: `id = ${q(F.mediaA1)}`, expect: "some" },
      { actor: "a1", where: `id = ${q(F.mediaA1p)}`, expect: "some" }, // their own unfinished upload
      { actor: "a1", where: `id = ${q(F.mediaA2)}`, expect: "none" },
      { actor: "a1", where: `id = ${q(F.mediaB1)}`, expect: "none" },
      { actor: "a2", where: `id = ${q(F.mediaA1)}`, expect: "none" },
      { actor: "coachA", where: `id = ${q(F.mediaA1)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.mediaA1p)}`, expect: "none" }, // a coach never sees a pending upload
      { actor: "coachA", where: `id = ${q(F.mediaA2)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.mediaB1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.mediaA1)}`, expect: "none" },
      { actor: "b1", where: `id = ${q(F.mediaA1)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.mediaA1)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.mediaA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.session_media (client_id, session_id, kind, storage_path, mime_type, bytes) values (${q(F.clientA2)}, ${q(F.sessA2)}, 'photo', '${F.clientA2}/x.jpg', 'image/jpeg', 1000)`, note: "cannot attach media to another client's session" },
      { actor: "a1", sql: `insert into public.session_media (client_id, session_id, kind, storage_path, mime_type, bytes) values (${q(F.clientA1)}, ${q(F.sessA1)}, 'photo', '${F.clientA2}/x.jpg', 'image/jpeg', 1000)`, note: "the file must be in the client's own folder" },
      { actor: "a1", sql: `insert into public.session_media (client_id, session_id, kind, storage_path, mime_type, bytes, status) values (${q(F.clientA1)}, ${q(F.sessA1)}, 'photo', '${F.clientA1}/y.jpg', 'image/jpeg', 1000, 'uploaded')`, note: "an upload starts as pending, never as already uploaded" },
      { actor: "a1", sql: `insert into public.session_media (client_id, session_id, kind, storage_path, mime_type, bytes) values (${q(F.clientA1)}, ${q(F.sessA1)}, 'video', '${F.clientA1}/z.mp4', 'video/mp4', 104857601)`, note: "100 MB at most" },
      { actor: "a1", sql: `insert into public.session_media (client_id, session_id, kind, storage_path, mime_type, bytes) values (${q(F.clientA1)}, ${q(F.sessA1)}, 'video', '${F.clientA1}/z.exe', 'application/x-msdownload', 1000)`, note: "only images and videos" },
      { actor: "a1", sql: `insert into public.session_media (client_id, session_id, kind, storage_path, mime_type, bytes) values (${q(F.clientA1)}, ${q(F.sessA1)}, 'photo', '${F.clientA1}/w.mp4', 'video/mp4', 1000)`, note: "a photo is an image" },
      { actor: "coachA", sql: `insert into public.session_media (client_id, session_id, kind, storage_path, mime_type, bytes) values (${q(F.clientA1)}, ${q(F.sessA1)}, 'photo', '${F.clientA1}/c.jpg', 'image/jpeg', 1000)`, note: "a coach cannot add media to a client's session" },
      { actor: "coachA", sql: `update public.session_media set caption = 'edited' where id = ${q(F.mediaA1)}`, note: "or edit it" },
      { actor: "coachA", sql: `delete from public.session_media where id = ${q(F.mediaA1)}`, note: "or delete it" },
      { actor: "a1", sql: `update public.session_media set storage_path = '${F.clientA1}/other.jpg' where id = ${q(F.mediaA1)}`, note: "where a file is cannot be changed" },
      { actor: "a1", sql: `update public.session_media set caption = 'x' where id = ${q(F.mediaA2)}`, note: "cannot edit another client's media" },
      { actor: "a1", sql: `delete from public.session_media where id = ${q(F.mediaA2)}`, note: "cannot delete another client's media" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.session_media (client_id, session_id, exercise_id, set_number, kind, storage_path, mime_type, bytes, duration_seconds) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.exGlobal)}, 2, 'video', '${F.clientA1}/${F.sessA1}/new.mp4', 'video/mp4', 8000000, 41.5)`, note: "a client attaches a video to a set" },
      { actor: "a1", sql: `update public.session_media set status = 'uploaded', caption = 'Last rep' where id = ${q(F.mediaA1p)}`, note: "and marks it uploaded once it has arrived" },
      { actor: "a1", sql: `delete from public.session_media where id = ${q(F.mediaA1)}`, note: "a client removes their own media" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  session_media_comments: {
    cls: "SPECIAL",
    reads: [
      { actor: "a1", where: `id = ${q(F.commentA1)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.commentA1)}`, expect: "some" },
      { actor: "a2", where: `id = ${q(F.commentA1)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.commentA1)}`, expect: "none" },
      { actor: "b1", where: `id = ${q(F.commentA1)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.commentA1)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.commentA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "coachB", sql: `insert into public.session_media_comments (media_id, author_id, author_role, body) values (${q(F.mediaA1)}, ${q(F.coachB)}, 'coach', 'Not my client')`, note: "another coach cannot comment" },
      { actor: "coachA", sql: `insert into public.session_media_comments (media_id, author_id, author_role, body) values (${q(F.mediaA1)}, ${q(F.coachB)}, 'coach', 'As someone else')`, note: "cannot comment as another person" },
      { actor: "coachA", sql: `insert into public.session_media_comments (media_id, author_id, author_role, body) values (${q(F.mediaA1)}, ${q(F.coachA)}, 'client', 'Pretending')`, note: "the role must be the commenter's real role" },
      { actor: "coachA", sql: `insert into public.session_media_comments (media_id, author_id, author_role, body) values (${q(F.mediaA1p)}, ${q(F.coachA)}, 'coach', 'On a pending upload')`, note: "no comments on something still uploading" },
      { actor: "a2", sql: `insert into public.session_media_comments (media_id, author_id, author_role, body) values (${q(F.mediaA1)}, ${q(F.a2)}, 'client', 'Not mine')`, note: "another client cannot comment" },
      { actor: "coachA", sql: `insert into public.session_media_comments (media_id, author_id, author_role, body) values (${q(F.mediaA1)}, ${q(F.coachA)}, 'coach', '')`, note: "a comment says something" },
      { actor: "a1", sql: `delete from public.session_media_comments where id = ${q(F.commentA1)}`, note: "a client cannot delete the coach's comment" },
      { actor: "a1", sql: `update public.session_media_comments set body = 'rewritten' where id = ${q(F.commentA1)}`, note: "comments are not edited" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.session_media_comments (media_id, author_id, author_role, body) values (${q(F.mediaA1)}, ${q(F.coachA)}, 'coach', 'Brace a little earlier')`, note: "a coach comments on their client's media" },
      { actor: "a1", sql: `insert into public.session_media_comments (media_id, author_id, author_role, body) values (${q(F.mediaA1)}, ${q(F.a1)}, 'client', 'Thanks, will do')`, note: "the client replies" },
      { actor: "coachA", sql: `delete from public.session_media_comments where id = ${q(F.commentA1)}`, note: "a coach removes their own comment" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  // Coach requests (PLAN-v3 Part 5)
  request_templates: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `id = ${q(F.tplA)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.tplB)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.tplA)}`, expect: "none" },
      { actor: "a1", where: `id = ${q(F.tplA)}`, expect: "none" }, // a client never sees a coach's template library
      { actor: "b1", where: `id = ${q(F.tplA)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.tplA)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.tplA)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.request_templates (coach_id, name, type, title) values (${q(F.coachA)}, 'x', 'photo', 'x')`, note: "a client cannot make templates" },
      { actor: "coachB", sql: `insert into public.request_templates (coach_id, name, type, title) values (${q(F.coachA)}, 'x', 'photo', 'x')`, note: "cannot make one in another coach's name" },
      { actor: "coachB", sql: `update public.request_templates set title = 'hijacked' where id = ${q(F.tplA)}`, note: "cannot edit another coach's template" },
      { actor: "coachB", sql: `delete from public.request_templates where id = ${q(F.tplA)}`, note: "or delete it" },
      { actor: "coachA", sql: `insert into public.request_templates (coach_id, name, type, title) values (${q(F.coachA)}, 'x', 'selfie_contest', 'x')`, note: "only the known kinds of request" },
      { actor: "coachA", sql: `insert into public.request_templates (coach_id, name, type, title, repeat_cap) values (${q(F.coachA)}, 'x', 'photo', 'x', 11)`, note: "the reminder cap stays small" },
      { actor: "coachA", sql: `insert into public.request_templates (coach_id, name, type, title, example_url) values (${q(F.coachA)}, 'x', 'photo', 'x', 'http://insecure.example/video')`, note: "an example link is https" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.request_templates (coach_id, name, type, title, instructions, reminder_mode, repeat_until_done, repeat_cap) values (${q(F.coachA)}, 'Warm-up routine breakdown', 'warmup_breakdown', 'Walk me through your warm-up', 'Video or text', 'any_workout', true, 2)`, note: "a coach saves a template" },
      { actor: "coachA", sql: `update public.request_templates set title = 'Bench form check' where id = ${q(F.tplA)}`, note: "and edits it" },
      { actor: "coachA", sql: `delete from public.request_templates where id = ${q(F.tplA)}`, note: "and deletes it" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  coach_requests: {
    cls: "SPECIAL",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.coach_requests (coach_id, client_id, type, title) values (${q(F.coachA)}, ${q(F.clientA1)}, 'photo', 'Asking myself')`, note: "a client cannot make a request" },
      { actor: "coachA", sql: `insert into public.coach_requests (coach_id, client_id, type, title) values (${q(F.coachA)}, ${q(F.clientB1)}, 'photo', 'Not my client')`, note: "a coach cannot ask another coach's client" },
      { actor: "coachA", sql: `insert into public.coach_requests (coach_id, client_id, type, title) values (${q(F.coachB)}, ${q(F.clientA1)}, 'photo', 'As another coach')`, note: "cannot ask in another coach's name" },
      { actor: "coachA", sql: `insert into public.coach_requests (coach_id, client_id, type, title, status) values (${q(F.coachA)}, ${q(F.clientA1)}, 'photo', 'Pre-answered', 'reviewed')`, note: "a request starts open" },
      { actor: "coachA", sql: `insert into public.coach_requests (coach_id, client_id, type, title, due_kind) values (${q(F.coachA)}, ${q(F.clientA1)}, 'photo', 'Due, but when?', 'by_date')`, note: "a date due needs a date" },
      { actor: "coachA", sql: `insert into public.coach_requests (coach_id, client_id, type, title, example_url) values (${q(F.coachA)}, ${q(F.clientA1)}, 'photo', 'x', 'javascript:alert(1)')`, note: "an example link is https" },
      { actor: "coachA", sql: `insert into public.coach_requests (coach_id, client_id, type, title) values (${q(F.coachA)}, ${q(F.clientA1)}, 'photo', '')`, note: "a request has a title" },
      { actor: "a1", sql: `update public.coach_requests set status = 'closed' where id = ${q(F.reqA1)}`, note: "a client cannot close or change a request" },
      { actor: "a1", sql: `delete from public.coach_requests where id = ${q(F.reqA1)}`, note: "or delete it" },
      { actor: "coachB", sql: `update public.coach_requests set title = 'hijacked' where id = ${q(F.reqA1)}`, note: "another coach cannot edit it" },
      { actor: "coachB", sql: `delete from public.coach_requests where id = ${q(F.reqA1)}`, note: "or delete it" },
      { actor: "coachA", sql: `update public.coach_requests set client_id = ${q(F.clientB1)} where id = ${q(F.reqA1)}`, note: "a request cannot be moved to another client" },
      { actor: "coachA", sql: `update public.coach_requests set coach_id = ${q(F.coachB)} where id = ${q(F.reqA1)}`, note: "or to another coach" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.coach_requests (coach_id, client_id, type, title, instructions, exercise_label, reminder_mode, repeat_until_done, repeat_cap) values (${q(F.coachA)}, ${q(F.clientA1)}, 'form_check_video', 'Deadlift form', 'Side on', 'Deadlift', 'at_exercise', true, 3)`, note: "a coach asks their client for a form video" },
      { actor: "coachA", sql: `insert into public.coach_requests (coach_id, client_id, type, title, due_kind, due_on) values (${q(F.coachA)}, ${q(F.clientA2)}, 'weigh_in', 'Weigh-in', 'by_date', current_date + 7)`, note: "with a due date" },
      { actor: "coachA", sql: `update public.coach_requests set status = 'closed', closed_at = now() where id = ${q(F.reqA1)}`, note: "a coach closes a request" },
      { actor: "coachA", sql: `delete from public.coach_requests where id = ${q(F.reqA2)}`, note: "or withdraws it" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  request_submissions: {
    cls: "SPECIAL",
    reads: [
      ...clientScopedReads("client_id"),
      { actor: "a1", where: `id = ${q(F.subA1p)}`, expect: "some" }, // their own unfinished upload
      { actor: "coachA", where: `id = ${q(F.subA1p)}`, expect: "none" }, // a coach never sees a pending upload
    ],
    denied: [
      { actor: "a1", sql: `insert into public.request_submissions (request_id, client_id, kind, body) values (${q(F.reqA2)}, ${q(F.clientA1)}, 'text', 'On their request')`, note: "cannot answer another client's request" },
      { actor: "a1", sql: `insert into public.request_submissions (request_id, client_id, kind, body) values (${q(F.reqA2)}, ${q(F.clientA2)}, 'text', 'As them')`, note: "cannot answer as another client" },
      { actor: "a1", sql: `insert into public.request_submissions (request_id, client_id, kind, body) values (${q(F.reqA1c)}, ${q(F.clientA1)}, 'text', 'Too late')`, note: "a closed request takes no more answers" },
      { actor: "coachA", sql: `insert into public.request_submissions (request_id, client_id, kind, body) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'text', 'Coach answering for them')`, note: "a coach cannot answer for a client" },
      { actor: "a1", sql: `insert into public.request_submissions (request_id, client_id, kind, storage_path, mime_type, bytes, status) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'video', '${F.clientA1}/${F.reqA1}/y.mp4', 'video/mp4', 1000, 'uploaded')`, note: "a video starts as pending, never as already uploaded" },
      { actor: "a1", sql: `insert into public.request_submissions (request_id, client_id, kind, storage_path, mime_type, bytes, status) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'video', '${F.clientA2}/x.mp4', 'video/mp4', 1000, 'pending')`, note: "the file must be in the client's own folder" },
      { actor: "a1", sql: `insert into public.request_submissions (request_id, client_id, kind, storage_path, mime_type, bytes, status) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'video', '${F.clientA1}/z.mp4', 'video/mp4', 104857601, 'pending')`, note: "100 MB at most" },
      { actor: "a1", sql: `insert into public.request_submissions (request_id, client_id, kind, storage_path, mime_type, bytes, status) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'photo', '${F.clientA1}/w.mp4', 'video/mp4', 1000, 'pending')`, note: "a photo is an image" },
      { actor: "a1", sql: `insert into public.request_submissions (request_id, client_id, kind, body) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'text', '   ')`, note: "a written answer says something" },
      { actor: "a1", sql: `insert into public.request_submissions (request_id, client_id, kind) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'number')`, note: "a number answer has a number" },
      { actor: "a1", sql: `insert into public.request_submissions (request_id, client_id, kind, body, verdict) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'text', 'Self-approved', 'looks_good')`, note: "a client cannot review their own answer" },
      { actor: "a1", sql: `update public.request_submissions set verdict = 'looks_good' where id = ${q(F.subA1)}`, note: "a client cannot mark their own answer as reviewed" },
      { actor: "a1", sql: `update public.request_submissions set review_comment = 'I am great' where id = ${q(F.subA1)}`, note: "or write the coach's comment" },
      { actor: "a1", sql: `update public.request_submissions set storage_path = '${F.clientA1}/other.jpg' where id = ${q(F.subA1)}`, note: "where the file is cannot be changed" },
      { actor: "coachA", sql: `update public.request_submissions set storage_path = '${F.clientA1}/other.jpg' where id = ${q(F.subA1)}`, note: "not even by the coach" },
      { actor: "coachA", sql: `update public.request_submissions set status = 'pending' where id = ${q(F.subA1)}`, note: "a coach cannot reopen an upload" },
      { actor: "coachA", sql: `update public.request_submissions set verdict = 'looks_good' where id = ${q(F.subA1p)}`, note: "a coach cannot review an unfinished upload" },
      { actor: "coachB", sql: `update public.request_submissions set verdict = 'redo' where id = ${q(F.subA1)}`, note: "another coach cannot review it" },
      { actor: "coachA", sql: `delete from public.request_submissions where id = ${q(F.subA1)}`, note: "a coach cannot delete a client's answer" },
      { actor: "a2", sql: `delete from public.request_submissions where id = ${q(F.subA1)}`, note: "another client cannot delete it" },
      { actor: "a2", sql: `update public.request_submissions set status = 'uploaded' where id = ${q(F.subA1p)}`, note: "another client cannot finish it" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.request_submissions (request_id, client_id, kind, body) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'text', 'I warm up with 5 minutes on the bike')`, note: "a client answers in writing" },
      { actor: "a1", sql: `insert into public.request_submissions (request_id, client_id, kind, value, unit) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'number', 81.4, 'kg')`, note: "or with a number" },
      { actor: "a1", sql: `insert into public.request_submissions (request_id, client_id, kind, storage_path, mime_type, bytes, duration_seconds, status) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'video', '${F.clientA1}/${F.reqA1}/new.mp4', 'video/mp4', 8000000, 38.5, 'pending')`, note: "or starts a video upload" },
      { actor: "a1", sql: `update public.request_submissions set status = 'uploaded' where id = ${q(F.subA1p)}`, note: "and marks it uploaded once it has arrived" },
      { actor: "coachA", sql: `update public.request_submissions set verdict = 'looks_good', review_comment = 'Great bar path' where id = ${q(F.subA1)}`, note: "a coach marks it looks good, with a comment" },
      { actor: "coachA", sql: `update public.request_submissions set verdict = 'redo', review_comment = 'Film from the side, please' where id = ${q(F.subA1)}`, note: "or asks for a redo, with a reason" },
      { actor: "a1", sql: `delete from public.request_submissions where id = ${q(F.subA1p)}`, note: "a client removes their own answer" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  request_events: {
    cls: "SPECIAL",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.request_events (request_id, client_id, kind, surface) values (${q(F.reqA2)}, ${q(F.clientA1)}, 'shown', 'today')`, note: "cannot record against another client's request" },
      { actor: "a1", sql: `insert into public.request_events (request_id, client_id, kind, surface) values (${q(F.reqA2)}, ${q(F.clientA2)}, 'shown', 'today')`, note: "or as another client" },
      { actor: "coachA", sql: `insert into public.request_events (request_id, client_id, kind, surface) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'shown', 'today')`, note: "a coach does not make a client's events" },
      { actor: "a1", sql: `insert into public.request_events (request_id, client_id, kind, reason, surface) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'shown', 'no_space', 'today')`, note: "a reason belongs only to \"I can't\"" },
      { actor: "a1", sql: `insert into public.request_events (request_id, client_id, kind, reason, surface) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'cant', 'because I said so', 'today')`, note: "reasons are a fixed list, never free text" },
      { actor: "a1", sql: `update public.request_events set kind = 'passed' where id = ${q(F.rqEvA1)}`, note: "events are not edited" },
      { actor: "a1", sql: `delete from public.request_events where id = ${q(F.rqEvA1)}`, note: "or deleted" },
      { actor: "coachA", sql: `delete from public.request_events where id = ${q(F.rqEvA1)}`, note: "not by the coach either" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.request_events (request_id, client_id, kind, reason, surface) values (${q(F.reqA1)}, ${q(F.clientA1)}, 'cant', 'no_space', 'today')`, note: "a client says they can't, with a reason chip" },
      { actor: "a1", sql: `insert into public.request_events (request_id, client_id, session_id, kind, surface) values (${q(F.reqA1)}, ${q(F.clientA1)}, ${q(F.sessA1)}, 'shown', 'exercise')`, note: "and a reminder being shown is counted" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  request_suggestions: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `client_id = ${q(F.clientA1)}`, expect: "some" },
      { actor: "coachA", where: `client_id = ${q(F.clientB1)}`, expect: "none" },
      { actor: "coachB", where: `client_id = ${q(F.clientA1)}`, expect: "none" },
      { actor: "a1", where: `client_id = ${q(F.clientA1)}`, expect: "none" }, // a client never sees what a coach was prompted to ask
      { actor: "b1", where: `client_id = ${q(F.clientB1)}`, expect: "none" },
      { actor: "stranger", where: `client_id = ${q(F.clientA1)}`, expect: "none" },
      { actor: "anon", where: `client_id = ${q(F.clientA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.request_suggestions (coach_id, client_id, key, decision) values (${q(F.coachA)}, ${q(F.clientA1)}, 'x', 'sent')`, note: "a client has no part in it" },
      { actor: "coachB", sql: `insert into public.request_suggestions (coach_id, client_id, key, decision) values (${q(F.coachB)}, ${q(F.clientA1)}, 'x', 'sent')`, note: "another coach cannot act on someone else's client" },
      { actor: "coachA", sql: `insert into public.request_suggestions (coach_id, client_id, key, decision) values (${q(F.coachB)}, ${q(F.clientA1)}, 'x', 'sent')`, note: "cannot act in another coach's name" },
      { actor: "coachA", sql: `insert into public.request_suggestions (coach_id, client_id, key, decision) values (${q(F.coachA)}, ${q(F.clientA1)}, 'x', 'auto_sent')`, note: "a suggestion is only ever sent or dismissed by the coach" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.request_suggestions (coach_id, client_id, key, decision) values (${q(F.coachA)}, ${q(F.clientA2)}, 'week1-squat', 'dismissed')`, note: "a coach dismisses a suggestion" },
      { actor: "coachA", sql: `delete from public.request_suggestions where client_id = ${q(F.clientA1)}`, note: "and can bring it back" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  // v3 Part 6 extras
  session_reactions: {
    cls: "SPECIAL",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a2", sql: `insert into public.session_reactions (client_id, session_id, author_id, author_role, reaction) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.a2)}, 'client', 'clap')`, note: "another client cannot react to this workout" },
      { actor: "coachB", sql: `insert into public.session_reactions (client_id, session_id, author_id, author_role, reaction) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.coachB)}, 'coach', 'clap')`, note: "another coach cannot either" },
      { actor: "coachA", sql: `insert into public.session_reactions (client_id, session_id, author_id, author_role, reaction) values (${q(F.clientB1)}, ${q(F.sessB1)}, ${q(F.coachA)}, 'coach', 'clap')`, note: "a coach cannot react to another coach's client" },
      { actor: "coachA", sql: `insert into public.session_reactions (client_id, session_id, author_id, author_role, reaction) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.coachB)}, 'coach', 'clap')`, note: "cannot react as someone else" },
      { actor: "a1", sql: `insert into public.session_reactions (client_id, session_id, author_id, author_role, reaction) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.a1)}, 'coach', 'clap')`, note: "the role must be the person's real role" },
      { actor: "coachA", sql: `insert into public.session_reactions (client_id, session_id, author_id, author_role, reaction) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.coachA)}, 'coach', 'skull')`, note: "only the fixed reactions" },
      { actor: "coachA", sql: `insert into public.session_reactions (client_id, session_id, author_id, author_role, reaction) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.coachA)}, 'coach', 'fire')`, note: "the same reaction twice is one reaction" },
      { actor: "a1", sql: `delete from public.session_reactions where id = ${q(F.reactA1)}`, note: "a client cannot remove the coach's reaction" },
      { actor: "coachA", sql: `update public.session_reactions set reaction = 'clap' where id = ${q(F.reactA1)}`, note: "reactions are not edited" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.session_reactions (client_id, session_id, author_id, author_role, reaction) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.coachA)}, 'coach', 'clap')`, note: "a coach reacts to their client's workout" },
      { actor: "a1", sql: `insert into public.session_reactions (client_id, session_id, author_id, author_role, reaction) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.a1)}, 'client', 'thumbs_up')`, note: "the client reacts back" },
      { actor: "coachA", sql: `delete from public.session_reactions where id = ${q(F.reactA1)}`, note: "a coach takes their own reaction back" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  session_comments: {
    cls: "SPECIAL",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a2", sql: `insert into public.session_comments (client_id, session_id, author_id, author_role, body) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.a2)}, 'client', 'Not my workout')`, note: "another client cannot comment" },
      { actor: "coachB", sql: `insert into public.session_comments (client_id, session_id, author_id, author_role, body) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.coachB)}, 'coach', 'Not my client')`, note: "another coach cannot comment" },
      { actor: "coachA", sql: `insert into public.session_comments (client_id, session_id, author_id, author_role, body) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.coachB)}, 'coach', 'As someone else')`, note: "cannot comment as someone else" },
      { actor: "coachA", sql: `insert into public.session_comments (client_id, session_id, author_id, author_role, body) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.coachA)}, 'client', 'Pretending')`, note: "the role must be real" },
      { actor: "coachA", sql: `insert into public.session_comments (client_id, session_id, author_id, author_role, body) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.coachA)}, 'coach', '   ')`, note: "a comment says something" },
      { actor: "coachA", sql: `insert into public.session_comments (client_id, session_id, author_id, author_role, body) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.coachA)}, 'coach', ${q("x".repeat(501))})`, note: "and stays short" },
      { actor: "a1", sql: `delete from public.session_comments where id = ${q(F.scmA1)}`, note: "a client cannot delete the coach's comment" },
      { actor: "a1", sql: `update public.session_comments set body = 'rewritten' where id = ${q(F.scmA1)}`, note: "comments are not edited" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.session_comments (client_id, session_id, author_id, author_role, body) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.coachA)}, 'coach', 'Lovely pace on the last set')`, note: "a coach comments on a workout" },
      { actor: "a1", sql: `insert into public.session_comments (client_id, session_id, author_id, author_role, body) values (${q(F.clientA1)}, ${q(F.sessA1)}, ${q(F.a1)}, 'client', 'Thanks, felt good')`, note: "the client replies" },
      { actor: "coachA", sql: `delete from public.session_comments where id = ${q(F.scmA1)}`, note: "a coach removes their own comment" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  progression_decisions: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `client_id = ${q(F.clientA1)}`, expect: "some" },
      { actor: "coachA", where: `client_id = ${q(F.clientB1)}`, expect: "none" },
      { actor: "coachB", where: `client_id = ${q(F.clientA1)}`, expect: "none" },
      { actor: "a1", where: `client_id = ${q(F.clientA1)}`, expect: "none" },
      { actor: "b1", where: `client_id = ${q(F.clientB1)}`, expect: "none" },
      { actor: "stranger", where: `client_id = ${q(F.clientA1)}`, expect: "none" },
      { actor: "anon", where: `client_id = ${q(F.clientA1)}`, expect: "none" },
    ],
    denied: [
      { actor: "a1", sql: `insert into public.progression_decisions (coach_id, client_id, key, decision) values (${q(F.coachA)}, ${q(F.clientA1)}, 'x', 'approved')`, note: "a client has no part in it" },
      { actor: "coachB", sql: `insert into public.progression_decisions (coach_id, client_id, key, decision) values (${q(F.coachB)}, ${q(F.clientA1)}, 'x', 'approved')`, note: "another coach cannot act on someone else's client" },
      { actor: "coachA", sql: `insert into public.progression_decisions (coach_id, client_id, key, decision) values (${q(F.coachB)}, ${q(F.clientA1)}, 'x', 'approved')`, note: "or in another coach's name" },
      { actor: "coachA", sql: `insert into public.progression_decisions (coach_id, client_id, key, decision) values (${q(F.coachA)}, ${q(F.clientA1)}, 'x', 'auto_applied')`, note: "only ever approved or dismissed by the coach" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.progression_decisions (coach_id, client_id, key, decision) values (${q(F.coachA)}, ${q(F.clientA2)}, 'ex-a:60', 'approved')`, note: "a coach approves a suggestion" },
      { actor: "coachA", sql: `delete from public.progression_decisions where client_id = ${q(F.clientA1)}`, note: "and can bring one back" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  request_submission_notes: {
    cls: "SPECIAL",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.request_submission_notes (submission_id, client_id, author_id, at_seconds, body) values (${q(F.subA1v)}, ${q(F.clientA1)}, ${q(F.a1)}, 4, 'Own video')`, note: "a client does not annotate their own video" },
      { actor: "coachB", sql: `insert into public.request_submission_notes (submission_id, client_id, author_id, at_seconds, body) values (${q(F.subA1v)}, ${q(F.clientA1)}, ${q(F.coachB)}, 4, 'Not my client')`, note: "another coach cannot" },
      { actor: "coachA", sql: `insert into public.request_submission_notes (submission_id, client_id, author_id, at_seconds, body) values (${q(F.subA1v)}, ${q(F.clientA1)}, ${q(F.coachB)}, 4, 'As someone else')`, note: "cannot write as someone else" },
      { actor: "coachA", sql: `insert into public.request_submission_notes (submission_id, client_id, author_id, at_seconds, body) values (${q(F.subA1)}, ${q(F.clientA1)}, ${q(F.coachA)}, 4, 'On a photo')`, note: "notes belong to videos" },
      { actor: "coachA", sql: `insert into public.request_submission_notes (submission_id, client_id, author_id, at_seconds, body) values (${q(F.subA1p)}, ${q(F.clientA1)}, ${q(F.coachA)}, 4, 'Unfinished upload')`, note: "and to finished ones" },
      { actor: "coachA", sql: `insert into public.request_submission_notes (submission_id, client_id, author_id, at_seconds, body) values (${q(F.subA1v)}, ${q(F.clientA2)}, ${q(F.coachA)}, 4, 'Wrong client')`, note: "the client must be the video's own" },
      { actor: "coachA", sql: `insert into public.request_submission_notes (submission_id, client_id, author_id, at_seconds, body) values (${q(F.subA1v)}, ${q(F.clientA1)}, ${q(F.coachA)}, 601, 'Past the end')`, note: "a moment within a video" },
      { actor: "coachA", sql: `insert into public.request_submission_notes (submission_id, client_id, author_id, at_seconds, body) values (${q(F.subA1v)}, ${q(F.clientA1)}, ${q(F.coachA)}, 4, '')`, note: "a note says something" },
      { actor: "a1", sql: `delete from public.request_submission_notes where id = ${q(F.rsnA1)}`, note: "a client cannot delete the coach's note" },
      { actor: "coachA", sql: `update public.request_submission_notes set body = 'rewritten' where id = ${q(F.rsnA1)}`, note: "notes are not edited" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.request_submission_notes (submission_id, client_id, author_id, at_seconds, body) values (${q(F.subA1v)}, ${q(F.clientA1)}, ${q(F.coachA)}, 12.5, 'Bar drifts forward here')`, note: "a coach notes a moment in the video" },
      { actor: "coachA", sql: `delete from public.request_submission_notes where id = ${q(F.rsnA1)}`, note: "and removes it" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  readiness_checks: {
    cls: "SPECIAL",
    reads: clientScopedReads("client_id"),
    denied: [
      { actor: "a1", sql: `insert into public.readiness_checks (client_id, check_date, sleep, soreness, energy) values (${q(F.clientA2)}, current_date - 1, 2, 2, 2)`, note: "cannot check in for another client" },
      { actor: "coachA", sql: `insert into public.readiness_checks (client_id, check_date, sleep, soreness, energy) values (${q(F.clientA1)}, current_date - 1, 2, 2, 2)`, note: "a coach cannot answer for a client" },
      { actor: "a1", sql: `insert into public.readiness_checks (client_id, check_date, sleep, soreness, energy) values (${q(F.clientA1)}, current_date - 1, 4, 2, 2)`, note: "each answer is one of three" },
      { actor: "a1", sql: `insert into public.readiness_checks (client_id, check_date, sleep, soreness, energy) values (${q(F.clientA1)}, current_date, 2, 2, 2)`, note: "one check a day (change it instead)" },
      { actor: "a1", sql: `update public.readiness_checks set energy = 1 where id = ${q(F.rdA2)}`, note: "cannot change another client's" },
      { actor: "coachA", sql: `update public.readiness_checks set energy = 1 where id = ${q(F.rdA1)}`, note: "a coach reads it but cannot change it" },
      { actor: "coachA", sql: `delete from public.readiness_checks where id = ${q(F.rdA1)}`, note: "or delete it" },
    ],
    allowed: [
      { actor: "a1", sql: `insert into public.readiness_checks (client_id, check_date, sleep, soreness, energy) values (${q(F.clientA1)}, current_date - 1, 3, 2, 2)`, note: "a client taps three answers" },
      { actor: "a1", sql: `update public.readiness_checks set energy = 2 where id = ${q(F.rdA1)}`, note: "and can change today's" },
      { actor: "a1", sql: `delete from public.readiness_checks where id = ${q(F.rdA1)}`, note: "or take it back" },
    ],
  },

  // ------------------------------------------------------------------------------------------
  // Video check-ins. The rules that matter: a draft is the sender's alone, nobody sees another client's, and no browser can
  // read the provider's ids or move a video along.
  video_messages: {
    cls: "SPECIAL",
    reads: [
      ...videoReads("id", {
        a1: { [F.videoA1]: "some", [F.videoA1d]: "none", [F.videoA1r]: "some", [F.videoA1rd]: "some", [F.videoA2]: "none", [F.videoB1]: "none", [F.videoA1x]: "none" },
        coachA: { [F.videoA1]: "some", [F.videoA1d]: "some", [F.videoA1r]: "some", [F.videoA1rd]: "none", [F.videoA2]: "some", [F.videoB1]: "none", [F.videoA1x]: "none" },
        coachB: { [F.videoA1]: "none", [F.videoA1d]: "none", [F.videoA1r]: "none", [F.videoB1]: "some" },
        a2: { [F.videoA1]: "none", [F.videoA1r]: "none", [F.videoA2]: "some" },
        b1: { [F.videoA1]: "none", [F.videoA1r]: "none", [F.videoB1]: "some" },
        stranger: { [F.videoA1]: "none" },
        anon: { [F.videoA1]: "none" },
      }),
    ],
    denied: [
      { actor: "coachA", sql: videoInsert(F.coachA, F.clientB1, "coach_review", F.coachA), note: "a coach cannot record for another coach's client" },
      { actor: "coachA", sql: videoInsert(F.coachB, F.clientA1, "coach_review", F.coachA), note: "or put another coach's name on it" },
      { actor: "coachA", sql: videoInsert(F.coachA, F.clientA1, "coach_review", F.a1), note: "or say the client made it" },
      { actor: "coachA", sql: `insert into public.video_messages (coach_id, client_id, kind, created_by, status) values (${q(F.coachA)}, ${q(F.clientA1)}, 'coach_review', ${q(F.coachA)}, 'published')`, note: "a video never arrives already published" },
      { actor: "coachA", sql: `insert into public.video_messages (coach_id, client_id, kind, created_by, checkin_id) values (${q(F.coachA)}, ${q(F.clientA1)}, 'coach_review', ${q(F.coachA)}, ${q(F.ciA2s)})`, note: "or against another client's check-in" },
      { actor: "a1", sql: videoInsert(F.coachA, F.clientA1, "coach_review", F.a1), note: "a client cannot make a coach review" },
      { actor: "a1", sql: videoReply(F.coachA, F.clientA2, F.a1, F.videoA2), note: "or reply as another client" },
      { actor: "a1", sql: videoReply(F.coachB, F.clientA1, F.a1, F.videoA1), note: "or send it to a coach who is not theirs" },
      { actor: "a1", sql: videoReply(F.coachA, F.clientA1, F.a1, F.videoA1d), note: "or reply to a draft they cannot see" },
      { actor: "a1", sql: videoReply(F.coachA, F.clientA1, F.a1, F.videoA2), note: "or to another client's review" },
      { actor: "a1", sql: videoReply(F.coachA, F.clientA1, F.a1, F.videoA1r), note: "or to a reply" },
      { actor: "a1", sql: videoInsert(F.coachA, F.clientA1, "client_reply", F.a1), note: "a reply answers something" },
      { actor: "a1", sql: `update public.video_messages set title = 'mine now' where id = ${q(F.videoA1)}`, note: "a client cannot edit the coach's review" },
      { actor: "a1", sql: `update public.video_messages set status = 'processing' where id = ${q(F.videoA1rd)}`, note: "only the server moves a video along" },
      { actor: "a1", sql: `update public.video_messages set parent_id = null where id = ${q(F.videoA1rd)}`, note: "what it answers is fixed" },
      { actor: "coachA", sql: `update public.video_messages set duration_s = 1 where id = ${q(F.videoA1d)}`, note: "duration comes from the provider" },
      { actor: "coachA", sql: `update public.video_messages set retention_until = now() + interval '10 years' where id = ${q(F.videoA1d)}`, note: "retention is the server's" },
      { actor: "coachA", sql: `update public.video_messages set client_id = ${q(F.clientA2)} where id = ${q(F.videoA1d)}`, note: "a video cannot be moved to another client" },
      { actor: "coachA", sql: `update public.video_messages set status = 'ready' where id = ${q(F.videoA1)}`, note: "publishing is not undone by editing" },
      { actor: "coachA", sql: `update public.video_messages set status = 'deleted' where id = ${q(F.videoA1d)}`, note: "deleting goes through the server, so the provider's copy goes too" },
      { actor: "coachA", sql: `update public.video_messages set trim_start_s = 5 where id = ${q(F.videoA1)}`, note: "a published video is not trimmed" },
      { actor: "coachA", sql: `update public.video_messages set title = 'x' where id = ${q(F.videoA1rd)}`, note: "a coach cannot touch an unsent reply" },
      { actor: "coachA", sql: `update public.video_messages set title = 'x' where id = ${q(F.videoA1r)}`, note: "or edit a sent one" },
      { actor: "coachB", sql: `update public.video_messages set title = 'x' where id = ${q(F.videoA1d)}`, note: "another coach changes nothing" },
      { actor: "coachA", sql: `delete from public.video_messages where id = ${q(F.videoA1d)}`, note: "no direct deletes" },
      { actor: "a1", sql: `delete from public.video_messages where id = ${q(F.videoA1rd)}`, note: "not even their own reply" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.video_messages (coach_id, client_id, kind, created_by, checkin_id, title) values (${q(F.coachA)}, ${q(F.clientA1)}, 'coach_review', ${q(F.coachA)}, ${q(F.ciA1s)}, 'Week 3')`, note: "a coach starts a review of a check-in" },
      { actor: "a1", sql: videoReply(F.coachA, F.clientA1, F.a1, F.videoA1), note: "a client starts a reply to a published review" },
      { actor: "coachA", sql: `update public.video_messages set title = 'Week 3 review', note = 'Great work', status = 'published' where id = ${q(F.videoA1d)}`, note: "the coach publishes a finished video" },
      { actor: "coachA", sql: `update public.video_messages set publish_when_ready = true, trim_start_s = 2 where id = ${q(F.videoA1d)}`, note: "and sets the trim and the publish choice" },
      { actor: "a1", sql: `update public.video_messages set status = 'published' where id = ${q(F.videoA1rd)}`, note: "a client sends their reply" },
    ],
  },

  video_assets: serviceOnly("video_id", F.videoA1, [
    `insert into public.video_assets (video_id, provider) values (${q(F.videoA1d)}, 'mock')`,
    `update public.video_assets set asset_id = 'stolen' where video_id = ${q(F.videoA1)}`,
    `delete from public.video_assets where video_id = ${q(F.videoA1)}`,
  ]),
  video_deletions: serviceOnly("asset_id", "asset-old", [
    `insert into public.video_deletions (provider, asset_id) values ('mock', 'asset-b1')`,
    `update public.video_deletions set done_at = now()`,
    `delete from public.video_deletions`,
  ]),
  video_upload_grants: serviceOnly("video_id", F.videoA1, [
    `insert into public.video_upload_grants (user_id) values (${q(F.coachA)})`,
    `delete from public.video_upload_grants`,
  ]),

  demo_rate_limits: serviceOnly("bucket", "signin:fixture", [
    `insert into public.demo_rate_limits (bucket, window_start) values ('signin:x', now())`,
    `update public.demo_rate_limits set hits = 1`,
    `delete from public.demo_rate_limits`,
    `select public.take_demo_rate_limit('signin:x', 1, 60)`,
  ]),

  video_transcripts: {
    cls: "SPECIAL",
    reads: videoReads("video_id", {
      a1: { [F.videoA1]: "some", [F.videoA1d]: "none", [F.videoA2]: "none", [F.videoB1]: "none" },
      coachA: { [F.videoA1]: "some", [F.videoA1d]: "some", [F.videoB1]: "none" },
      coachB: { [F.videoA1]: "none", [F.videoB1]: "some" },
      a2: { [F.videoA1]: "none", [F.videoA2]: "some" },
      stranger: { [F.videoA1]: "none" },
      anon: { [F.videoA1]: "none" },
    }),
    denied: [
      { actor: "a1", sql: `update public.video_transcripts set text = 'x' where video_id = ${q(F.videoA1)}`, note: "a client cannot rewrite what was said" },
      { actor: "coachB", sql: `update public.video_transcripts set text = 'x' where video_id = ${q(F.videoA1)}`, note: "nor another coach" },
      { actor: "coachA", sql: `update public.video_transcripts set status = 'failed' where video_id = ${q(F.videoA1)}`, note: "only the words can be corrected" },
      { actor: "coachA", sql: `insert into public.video_transcripts (video_id, text) values (${q(F.videoA1r)}, 'planted')`, note: "transcripts are written by the server" },
      { actor: "coachA", sql: `delete from public.video_transcripts where video_id = ${q(F.videoA1)}`, note: "and not deleted by hand" },
    ],
    allowed: [{ actor: "coachA", sql: `update public.video_transcripts set text = 'Corrected', vtt = 'WEBVTT' where video_id = ${q(F.videoA1)}`, note: "the coach corrects the words" }],
  },

  video_chapters: {
    cls: "SPECIAL",
    reads: [
      ...videoReads("id", {
        a1: { [F.chapterA1]: "some", [F.chapterA1ai]: "none", [F.chapterB1]: "none" },
        coachA: { [F.chapterA1]: "some", [F.chapterA1ai]: "some", [F.chapterB1]: "none" },
        a2: { [F.chapterA1]: "none" },
        coachB: { [F.chapterA1]: "none", [F.chapterB1]: "some" },
        stranger: { [F.chapterA1]: "none" },
        anon: { [F.chapterA1]: "none" },
      }),
    ],
    denied: [
      { actor: "a1", sql: `insert into public.video_chapters (video_id, start_s, title) values (${q(F.videoA1)}, 1, 'x')`, note: "a client cannot add chapters" },
      { actor: "coachB", sql: `insert into public.video_chapters (video_id, start_s, title) values (${q(F.videoA1)}, 1, 'x')`, note: "nor another coach" },
      { actor: "coachA", sql: `insert into public.video_chapters (video_id, start_s, title, source, approved) values (${q(F.videoA1)}, 1, 'x', 'ai', true)`, note: "an AI suggestion is never born approved" },
      { actor: "coachA", sql: `update public.video_chapters set source = 'coach' where id = ${q(F.chapterA1ai)}`, note: "or relabelled as the coach's own" },
      { actor: "a1", sql: `update public.video_chapters set approved = true where id = ${q(F.chapterA1ai)}`, note: "a client approves nothing" },
      { actor: "a1", sql: `delete from public.video_chapters where id = ${q(F.chapterA1)}`, note: "and deletes nothing" },
    ],
    allowed: [
      { actor: "coachA", sql: `insert into public.video_chapters (video_id, start_s, title, data_ref) values (${q(F.videoA1d)}, 42, 'Weight trend', '{"kind":"weight_trend"}')`, note: "the coach marks a data moment" },
      { actor: "coachA", sql: `update public.video_chapters set approved = true, title = 'Better title' where id = ${q(F.chapterA1ai)}`, note: "and approves a suggestion" },
      { actor: "coachA", sql: `delete from public.video_chapters where id = ${q(F.chapterA1)}`, note: "or removes one" },
    ],
  },

  video_summaries: {
    cls: "SPECIAL",
    reads: videoReads("video_id", {
      a1: { [F.videoA1]: "none", [F.videoB1]: "none" }, // not approved yet
      b1: { [F.videoB1]: "some" }, // approved
      coachA: { [F.videoA1]: "some", [F.videoB1]: "none" },
      coachB: { [F.videoA1]: "none", [F.videoB1]: "some" },
      a2: { [F.videoA1]: "none" },
      stranger: { [F.videoB1]: "none" },
      anon: { [F.videoB1]: "none" },
    }),
    denied: [
      { actor: "a1", sql: `update public.video_summaries set approved_by_coach = true where video_id = ${q(F.videoA1)}`, note: "a client cannot approve" },
      { actor: "coachB", sql: `update public.video_summaries set approved_by_coach = true where video_id = ${q(F.videoA1)}`, note: "nor another coach" },
      { actor: "coachA", sql: `insert into public.video_summaries (video_id, approved_by_coach) values (${q(F.videoA1d)}, true)`, note: "a draft is never born approved" },
      { actor: "coachA", sql: `update public.video_summaries set video_id = ${q(F.videoA1d)} where video_id = ${q(F.videoA1)}`, note: "a summary stays with its video" },
    ],
    allowed: [
      { actor: "coachA", sql: `update public.video_summaries set approved_by_coach = true where video_id = ${q(F.videoA1)}`, note: "the coach approves" },
      { actor: "coachA", sql: `insert into public.video_summaries (video_id, summary) values (${q(F.videoA1d)}, '["a"]')`, note: "and saves a new draft" },
    ],
  },

  video_views: {
    cls: "SPECIAL",
    reads: videoReads("video_id", {
      a1: { [F.videoA1]: "some", [F.videoB1]: "none" },
      coachA: { [F.videoA1]: "some", [F.videoB1]: "none" },
      coachB: { [F.videoA1]: "none", [F.videoB1]: "some" },
      a2: { [F.videoA1]: "none" },
      stranger: { [F.videoA1]: "none" },
      anon: { [F.videoA1]: "none" },
    }),
    denied: [
      { actor: "a2", sql: `insert into public.video_views (video_id, viewer_id) values (${q(F.videoA1)}, ${q(F.a2)})`, note: "no progress on a video they cannot see" },
      { actor: "a1", sql: `insert into public.video_views (video_id, viewer_id) values (${q(F.videoA1d)}, ${q(F.a1)})`, note: "nor on a draft" },
      { actor: "coachA", sql: `insert into public.video_views (video_id, viewer_id) values (${q(F.videoA1)}, ${q(F.a2)})`, note: "nobody records someone else's watching" },
      { actor: "coachA", sql: `update public.video_views set completed = true where video_id = ${q(F.videoA1)} and viewer_id = ${q(F.a1)}`, note: "the coach reads it and cannot change it" },
      { actor: "a1", sql: `update public.video_views set first_viewed_at = now() - interval '1 year' where video_id = ${q(F.videoA1)}`, note: "the first viewing keeps its date" },
    ],
    allowed: [
      { actor: "a1", sql: `update public.video_views set watched_seconds = 40, last_position_s = 33 where video_id = ${q(F.videoA1)}`, note: "a client saves where they are up to" },
      { actor: "coachA", sql: `insert into public.video_views (video_id, viewer_id) values (${q(F.videoA1d)}, ${q(F.coachA)})`, note: "a coach previewing their own" },
    ],
  },

  video_comments: {
    cls: "SPECIAL",
    reads: videoReads("id", {
      a1: { [F.vcommentA1]: "some", [F.vcommentB1]: "none" },
      coachA: { [F.vcommentA1]: "some", [F.vcommentB1]: "none" },
      coachB: { [F.vcommentA1]: "none", [F.vcommentB1]: "some" },
      a2: { [F.vcommentA1]: "none" },
      stranger: { [F.vcommentA1]: "none" },
      anon: { [F.vcommentA1]: "none" },
    }),
    denied: [
      { actor: "a2", sql: videoComment(F.videoA1, F.a2, "client"), note: "another client cannot comment" },
      { actor: "coachB", sql: videoComment(F.videoA1, F.coachB, "coach"), note: "nor another coach" },
      { actor: "a1", sql: videoComment(F.videoA1d, F.a1, "client"), note: "no comments on a draft they cannot see" },
      { actor: "a1", sql: videoComment(F.videoA1rd, F.a1, "client"), note: "or on a reply not yet sent" },
      { actor: "a1", sql: videoComment(F.videoA1, F.a1, "coach"), note: "the role is the commenter's own" },
      { actor: "coachA", sql: videoComment(F.videoA1, F.a1, "client"), note: "and so is the name" },
      { actor: "a1", sql: `delete from public.video_comments where id = ${q(F.vcommentA1)}`, note: "a client cannot delete the coach's comment" },
      { actor: "coachA", sql: `update public.video_comments set body = 'edited' where id = ${q(F.vcommentA1)}`, note: "comments are not edited" },
    ],
    allowed: [
      { actor: "a1", sql: videoComment(F.videoA1, F.a1, "client"), note: "a client comments at a moment" },
      { actor: "coachA", sql: videoComment(F.videoA1d, F.coachA, "coach"), note: "a coach notes something on a draft" },
      { actor: "coachA", sql: `delete from public.video_comments where id = ${q(F.vcommentA1)}`, note: "and removes their own" },
    ],
  },

  video_cost_log: {
    cls: "SPECIAL",
    reads: [
      { actor: "coachA", where: `id = ${q(F.vcostA)}`, expect: "some" },
      { actor: "coachA", where: `id = ${q(F.vcostB)}`, expect: "none" },
      { actor: "coachB", where: `id = ${q(F.vcostA)}`, expect: "none" },
      { actor: "a1", where: `id = ${q(F.vcostA)}`, expect: "none" },
      { actor: "stranger", where: `id = ${q(F.vcostA)}`, expect: "none" },
      { actor: "anon", where: `id = ${q(F.vcostA)}`, expect: "none" },
    ],
    denied: [
      { actor: "coachA", sql: `insert into public.video_cost_log (coach_id, provider, kind, minutes) values (${q(F.coachA)}, 'mock', 'processing', 1)`, note: "the server writes the ledger" },
      { actor: "coachA", sql: `update public.video_cost_log set minutes = 0 where id = ${q(F.vcostA)}`, note: "used minutes cannot be zeroed" },
      { actor: "coachA", sql: `delete from public.video_cost_log where id = ${q(F.vcostA)}`, note: "or removed" },
    ],
    allowed: [],
  },
};
