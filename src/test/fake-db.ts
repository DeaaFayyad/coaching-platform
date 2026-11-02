type Row = Record<string, unknown>;

export interface FakeDbOptions {
  /** The API's maximum rows per response. Hosted Supabase defaults to 1,000, and quietly cuts off anything beyond it. */
  maxRows?: number;
  rpcs?: Record<string, (args: Record<string, unknown>) => unknown>;
}

/**
 * A small in-memory stand-in for the Supabase client: enough of the query builder (eq, in, gte, lte, not, order, limit,
 * upsert) to run the app's data loaders against plain arrays. It counts requests and cuts responses at `maxRows`, like the
 * real API, so a test can prove a loader makes a fixed number of requests and doesn't rely on a huge response.
 */
export function fakeDb(tables: Record<string, Row[]>, options: FakeDbOptions = {}) {
  const maxRows = options.maxRows ?? 1000;
  const requests: { kind: "from" | "rpc"; name: string; op: string }[] = [];
  const written: Record<string, Row[]> = {};
  const cmp = (a: unknown, b: unknown) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);

  function from(table: string) {
    let rows: Row[] = [...(tables[table] ?? [])];
    let limit = maxRows;
    let op = "select";
    let upsertRows: Row[] | null = null;
    let single = false;
    const q: Record<string, unknown> = {};
    const chain = (f: () => void) => () => (f(), q);
    q.select = chain(() => void 0);
    q.eq = (c: string, v: unknown) => (rows = rows.filter((r) => r[c] === v), q);
    q.neq = (c: string, v: unknown) => (rows = rows.filter((r) => r[c] !== v), q);
    q.in = (c: string, vs: unknown[]) => (rows = rows.filter((r) => vs.includes(r[c])), q);
    q.gte = (c: string, v: unknown) => (rows = rows.filter((r) => cmp(r[c], v) >= 0), q);
    q.lte = (c: string, v: unknown) => (rows = rows.filter((r) => cmp(r[c], v) <= 0), q);
    q.gt = (c: string, v: unknown) => (rows = rows.filter((r) => cmp(r[c], v) > 0), q);
    q.lt = (c: string, v: unknown) => (rows = rows.filter((r) => cmp(r[c], v) < 0), q);
    q.is = (c: string, v: unknown) => (rows = rows.filter((r) => (r[c] ?? null) === v), q);
    q.not = (c: string, operator: string, v: unknown) => (operator === "is" ? (rows = rows.filter((r) => (r[c] ?? null) !== v)) : null, q);
    q.order = (c: string, o?: { ascending?: boolean }) => (rows = [...rows].sort((a, b) => (o?.ascending === false ? -cmp(a[c], b[c]) : cmp(a[c], b[c]))), q);
    q.limit = (n: number) => ((limit = Math.min(n, maxRows)), q);
    q.maybeSingle = () => ((single = true), q);
    q.upsert = (r: Row | Row[]) => ((op = "upsert"), (upsertRows = Array.isArray(r) ? r : [r]), q);
    q.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
      requests.push({ kind: "from", name: table, op });
      if (upsertRows) {
        written[table] = [...(written[table] ?? []), ...upsertRows];
        return Promise.resolve({ data: null, error: null }).then(resolve, reject);
      }
      const data = rows.slice(0, limit);
      return Promise.resolve({ data: single ? (data[0] ?? null) : data, error: null }).then(resolve, reject);
    };
    return q;
  }

  const rpc = async (name: string, args: Record<string, unknown>) => {
    requests.push({ kind: "rpc", name, op: "rpc" });
    const fn = options.rpcs?.[name];
    return fn ? { data: fn(args), error: null } : { data: null, error: { message: `no fake for ${name}` } };
  };

  return { db: { from, rpc } as never, requests, written };
}
