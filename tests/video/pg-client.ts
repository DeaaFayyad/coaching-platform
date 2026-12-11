import type { PGlite } from "@electric-sql/pglite";

/**
 * The parts of the Supabase client the video store uses, answered by the in-process Postgres with every real migration, as the
 * service role would be (no row-level security). It lets the store be tested against the real tables, constraints and triggers.
 */
type Row = Record<string, unknown>;

const NUMERIC = 1700;
const identifier = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`not a column name: ${name}`);
  return `"${name}"`;
};
const columns = (list: string) => (list === "*" ? "*" : list.split(",").map((c) => identifier(c.trim())).join(", "));
const value = (v: unknown) => (v !== null && typeof v === "object" && !(v instanceof Date) ? JSON.stringify(v) : v);

export function pgClient(db: PGlite) {
  function from(table: string) {
    let op: "select" | "insert" | "update" | "delete" | "upsert" = "select";
    let selected = "*";
    let returning: string | null = null;
    let rows: Row[] = [];
    let patch: Row = {};
    let conflict = "";
    let limit: number | null = null;
    let order = "";
    let single: "maybe" | "one" | null = null;
    let countOnly = false;
    const filters: { sql: (param: (v: unknown) => string) => string }[] = [];

    const compare = (column: string, operator: string, v: unknown) => filters.push({ sql: (p) => `${identifier(column)} ${operator} ${p(v)}` });

    const q = {
      select(list = "*", options?: { count?: string; head?: boolean }) {
        if (op === "select") selected = list;
        else returning = list;
        countOnly = Boolean(options?.head);
        return q;
      },
      insert(r: Row | Row[]) {
        op = "insert";
        rows = Array.isArray(r) ? r : [r];
        return q;
      },
      upsert(r: Row | Row[], options?: { onConflict?: string }) {
        op = "upsert";
        rows = Array.isArray(r) ? r : [r];
        conflict = options?.onConflict ?? "";
        return q;
      },
      update(p: Row) {
        op = "update";
        patch = p;
        return q;
      },
      delete() {
        op = "delete";
        return q;
      },
      eq: (c: string, v: unknown) => (compare(c, "=", v), q),
      gte: (c: string, v: unknown) => (compare(c, ">=", v), q),
      lt: (c: string, v: unknown) => (compare(c, "<", v), q),
      lte: (c: string, v: unknown) => (compare(c, "<=", v), q),
      neq: (c: string, v: unknown) => (compare(c, "<>", v), q),
      is: (c: string, v: unknown) => (filters.push({ sql: () => `${identifier(c)} is ${v === null ? "null" : v ? "true" : "false"}` }), q),
      in: (c: string, vs: unknown[]) => (filters.push({ sql: (p) => `${identifier(c)} in (${vs.map(p).join(", ") || "null"})` }), q),
      order: (c: string, o?: { ascending?: boolean }) => ((order = ` order by ${identifier(c)} ${o?.ascending === false ? "desc" : "asc"}`), q),
      limit: (n: number) => ((limit = n), q),
      maybeSingle: () => ((single = "maybe"), q),
      single: () => ((single = "one"), q),
      then<A, B>(resolve: (v: { data: unknown; error: { code?: string; message: string } | null; count: number | null }) => A, reject?: (e: unknown) => B) {
        return run().then(resolve, reject);
      },
    };

    async function run() {
      const params: unknown[] = [];
      const p = (v: unknown) => `$${params.push(value(v))}`;
      const where = () => (filters.length ? ` where ${filters.map((f) => f.sql(p)).join(" and ")}` : "");
      const name = `public.${identifier(table)}`;
      let sql: string;
      if (op === "select") sql = countOnly ? `select count(*)::int as n from ${name}${where()}` : `select ${columns(selected)} from ${name}${where()}${order}${limit === null ? "" : ` limit ${limit}`}`;
      else if (op === "delete") sql = `delete from ${name}${where()}`;
      else if (op === "update") {
        const set = Object.entries(patch).map(([k, v]) => `${identifier(k)} = ${p(v)}`).join(", ");
        sql = `update ${name} set ${set}${where()}`;
      } else {
        const keys = Object.keys(rows[0]);
        const tuples = rows.map((r) => `(${keys.map((k) => p(r[k])).join(", ")})`).join(", ");
        sql = `insert into ${name} (${keys.map(identifier).join(", ")}) values ${tuples}`;
        if (op === "upsert") sql += ` on conflict (${identifier(conflict)}) do update set ${keys.filter((k) => k !== conflict).map((k) => `${identifier(k)} = excluded.${identifier(k)}`).join(", ")}`;
      }
      if (returning) sql += ` returning ${columns(returning)}`;

      try {
        const result = await db.query<Row>(sql, params);
        if (countOnly) return { data: null, error: null, count: Number(result.rows[0]?.n ?? 0) };
        const numeric = new Set(result.fields.filter((f) => f.dataTypeID === NUMERIC).map((f) => f.name));
        const data = result.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : numeric.has(k) && v !== null ? Number(v) : v])));
        if (single) return { data: data[0] ?? null, error: single === "one" && data.length === 0 ? { code: "PGRST116", message: "no rows" } : null, count: null };
        return { data: op === "select" || returning ? data : null, error: null, count: null };
      } catch (e) {
        const error = e as { code?: string; message: string };
        return { data: null, error: { code: error.code, message: error.message }, count: null };
      }
    }
    return q;
  }
  return { from };
}
