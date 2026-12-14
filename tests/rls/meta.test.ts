import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "./harness";
import { matrix } from "./matrix";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
});

afterAll(async () => {
  await db.close();
});

const rows = async <T>(sql: string) => (await db.query<T>(sql)).rows;

/** SECURITY DEFINER functions we have reviewed. Adding one means adding it here on purpose. */
const REVIEWED_DEFINER_FUNCTIONS = new Set([
  "app.my_role",
  "app.is_coach",
  "app.my_client_id",
  "app.coach_owns_client",
  "app.is_client_self",
  "app.is_coach_of_profile",
  "app.is_client_of_coach",
  "app.create_client_private",
  "app.coach_owns_program",
  "app.can_read_program",
  "app.coach_owns_meal_plan",
  "app.can_read_meal_plan",
  "app.check_in_is_pending", // reads check_ins for the caller's own client id only; returns a boolean
  "app.touch_thread", // trigger: bumps threads.last_message_at; participants have no UPDATE policy on threads
  "app.guard_flag_source", // trigger: refuses a coach-visible flag made from a private note; reads note visibility only and returns nothing to the caller
  "app.journal_released", // the sealing rule: returns only a boolean from check-ins, coach settings and the coach's timezone
  "app.quick_log_activity", // counts of days a client logged for the caller's own clients; never content, never private entries
  "app.sync_request_status", // trigger: moves one coach_request's status along when an answer arrives or is reviewed; reads and updates only that request, returns nothing
  "app.queue_video_deletion", // trigger: queues a provider asset for deletion when its row goes; writes only video_deletions
  "app.my_journal_release", // one word (the release rule) for the calling client's own coach; anyone else gets the default
]);

/** Tables that intentionally have no end-user policies (service role only). */
const SERVICE_ONLY_TABLES = new Set<string>(["job_runs", "exercise_import_map", "video_assets", "video_deletions", "video_upload_grants", "demo_rate_limits"]);

describe("RLS meta checks (these fail the build if a table ships without coverage)", () => {
  it("every public table has row level security enabled", async () => {
    const off = await rows<{ relname: string }>(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`);
    expect(off.map((r) => r.relname)).toEqual([]);
  });

  it("every public table is registered in the RLS matrix, and the matrix lists no phantom tables", async () => {
    const tables = (await rows<{ relname: string }>(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`)).map((r) => r.relname);
    expect(Object.keys(matrix).sort()).toEqual(tables);
  });

  it("every table has at least one policy unless explicitly service-only", async () => {
    const tables = (await rows<{ relname: string }>(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')`)).map((r) => r.relname);
    const withPolicy = new Set((await rows<{ tablename: string }>(`select distinct tablename from pg_policies where schemaname = 'public'`)).map((r) => r.tablename));
    const missing = tables.filter((t) => !withPolicy.has(t) && !SERVICE_ONLY_TABLES.has(t));
    expect(missing).toEqual([]);
  });

  it("all policies apply to `authenticated` only (never public/anon)", async () => {
    const bad = await rows<{ tablename: string; policyname: string; roles: string }>(`
      select tablename, policyname, roles::text from pg_policies
      where schemaname = 'public' and roles::text <> '{authenticated}'`);
    expect(bad).toEqual([]);
  });

  it("no policy is a blanket `true`", async () => {
    const bad = await rows<{ tablename: string; policyname: string }>(`
      select tablename, policyname from pg_policies
      where schemaname = 'public' and (trim(qual) = 'true' or trim(with_check) = 'true')`);
    expect(bad).toEqual([]);
  });

  it("every SECURITY DEFINER function is reviewed and pins an empty search_path", async () => {
    const fns = await rows<{ qualified: string; proconfig: string[] | null }>(`
      select n.nspname || '.' || p.proname as qualified, p.proconfig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'app') and p.prosecdef`);
    const unreviewed = fns.filter((f) => !REVIEWED_DEFINER_FUNCTIONS.has(f.qualified)).map((f) => f.qualified);
    expect(unreviewed, "new SECURITY DEFINER function: review it, then add it to REVIEWED_DEFINER_FUNCTIONS").toEqual([]);

    const unpinned = fns.filter((f) => !(f.proconfig ?? []).some((c) => c.replace(/\s/g, "") === 'search_path=""')).map((f) => f.qualified);
    expect(unpinned).toEqual([]);
  });

  it("no SECURITY DEFINER function lives in `public` (functions there are callable through the API)", async () => {
    const fns = await rows<{ proname: string }>(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef`);
    expect(fns).toEqual([]);
  });

  it("no function in `public` (an API-callable RPC) is executable by anon", async () => {
    const fns = await rows<{ proname: string }>(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege('anon', p.oid, 'execute')`);
    expect(fns.map((f) => f.proname)).toEqual([]);
  });

  it("every RPC in `public` is SECURITY INVOKER, so RLS governs what it can touch", async () => {
    const fns = await rows<{ proname: string }>(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prokind = 'f' and p.prosecdef`);
    expect(fns).toEqual([]);
  });

  it("the anon role has no privileges on any application table", async () => {
    const grants = await rows<{ table_name: string }>(`
      select distinct table_name from information_schema.role_table_grants
      where grantee = 'anon' and table_schema = 'public'`);
    expect(grants).toEqual([]);
  });

  it("signed-in users cannot TRUNCATE (it bypasses RLS), reference or create triggers", async () => {
    const grants = await rows<{ table_name: string; privilege_type: string }>(`
      select table_name, privilege_type from information_schema.role_table_grants
      where grantee = 'authenticated' and table_schema = 'public'
        and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')`);
    expect(grants).toEqual([]);
  });
});
