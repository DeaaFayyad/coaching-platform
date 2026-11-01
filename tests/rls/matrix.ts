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
};
