import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listMigrations } from "../../scripts/lib/migrations";

const here = path.dirname(fileURLToPath(import.meta.url));

/** In-process Postgres with the Supabase shim and every real migration applied. */
export async function createTestDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(fs.readFileSync(path.join(here, "shim.sql"), "utf8"));
  for (const m of listMigrations()) {
    try {
      await db.exec(m.sql);
    } catch (err) {
      throw new Error(`Migration ${m.file} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return db;
}

export type Actor =
  | { kind: "superuser" }
  | { kind: "anon" }
  | { kind: "authenticated"; userId: string };

export interface TryResult {
  ok: boolean;
  rows: Record<string, unknown>[];
  affected: number;
  error?: string;
  code?: string;
}

export interface Session {
  /** Run a statement; throws on error. */
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[]; affected: number }>;
  /** Run a statement inside a savepoint so a failure doesn't abort the surrounding transaction. */
  attempt: (sql: string, params?: unknown[]) => Promise<TryResult>;
  count: (table: string, where?: string, params?: unknown[]) => Promise<number>;
  /** Switch the current transaction to another actor (e.g. superuser setup, then act as a coach). */
  become: (actor: Actor) => Promise<void>;
}

/**
 * Runs `fn` as the given actor inside a transaction that is ALWAYS rolled back, so tests never
 * leak state into each other. Authenticated actors get `SET LOCAL ROLE authenticated` and JWT claims,
 * exactly how PostgREST presents a signed-in user to Postgres.
 */
export async function as<T>(db: PGlite, actor: Actor, fn: (s: Session) => Promise<T>): Promise<T> {
  await db.exec("begin");
  try {
    if (actor.kind === "anon") {
      await db.exec("set local role anon");
    } else if (actor.kind === "authenticated") {
      await db.exec("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)", [
        JSON.stringify({ sub: actor.userId, role: "authenticated" }),
        actor.userId,
      ]);
    }

    const session: Session = {
      become: async (next) => {
        await db.exec("reset role");
        if (next.kind === "anon") await db.exec("set local role anon");
        else if (next.kind === "authenticated") {
          await db.exec("set local role authenticated");
          await db.query("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)", [
            JSON.stringify({ sub: next.userId, role: "authenticated" }),
            next.userId,
          ]);
        }
      },
      query: async (sql, params) => {
        const r = await db.query(sql, params as unknown[] | undefined);
        return { rows: r.rows as never, affected: r.affectedRows ?? r.rows.length };
      },
      attempt: async (sql, params) => {
        await db.exec("savepoint attempt_sp");
        try {
          const r = await db.query(sql, params as unknown[] | undefined);
          await db.exec("release savepoint attempt_sp");
          return { ok: true, rows: r.rows as Record<string, unknown>[], affected: r.affectedRows ?? r.rows.length };
        } catch (err) {
          await db.exec("rollback to savepoint attempt_sp");
          const e = err as { message?: string; code?: string };
          return { ok: false, rows: [], affected: 0, error: e.message, code: e.code };
        }
      },
      count: async (table, where, params) => {
        const r = await session.attempt(
          `select count(*)::int as n from ${table}${where ? ` where ${where}` : ""}`,
          params,
        );
        // A denied read (e.g. anon has no privilege) is "can see zero rows".
        return r.ok ? Number(r.rows[0].n) : 0;
      },
    };
    return await fn(session);
  } finally {
    await db.exec("rollback");
  }
}
