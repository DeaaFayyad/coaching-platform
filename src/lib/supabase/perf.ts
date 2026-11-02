import { log, type LogMeta } from "@/lib/logger";

/**
 * Optional request log for finding slow or repeated database calls (set PERF_LOG=1). One line per Supabase request from
 * the server: which endpoint, the status and how long it took. Never the filters, ids, headers or any data, so it is safe to
 * paste into a bug report. Repeated lines for the same table inside one page load are what an N+1 looks like.
 */
export const perfLogEnabled = (): boolean => process.env.PERF_LOG === "1";

/** "rest/check_ins", "rpc/nutrition_day_totals", "auth/user", "storage/progress-photos": the endpoint and nothing after it. */
export function describeRequest(url: string): string {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    return "unknown";
  }
  const parts = path.split("/").filter(Boolean); // e.g. ["rest", "v1", "check_ins"]
  const [service, , first, second] = parts;
  if (service === "rest") return first === "rpc" ? `rpc/${second ?? "?"}` : `rest/${first ?? "?"}`;
  if (service === "auth") return `auth/${first ?? "?"}`;
  if (service === "storage") {
    // /storage/v1/object/<bucket>/..., or /storage/v1/object/sign|public|authenticated/<bucket>/...
    const seg = parts[3];
    return `storage/${(seg === "sign" || seg === "public" || seg === "authenticated" ? parts[4] : seg) ?? "?"}`;
  }
  return service ?? "unknown";
}

type Sink = (meta: LogMeta) => void;

/** Wraps fetch so each call is timed and reported. The response is returned untouched. */
export function instrumentedFetch(base: typeof fetch = fetch, sink: Sink = (meta) => log.info("db.request", meta)): typeof fetch {
  return async (input, init) => {
    const started = performance.now();
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
    try {
      const res = await base(input, init);
      sink({ op: `${method} ${describeRequest(url)}`, status: res.status, ms: Math.round(performance.now() - started) });
      return res;
    } catch (e) {
      sink({ op: `${method} ${describeRequest(url)}`, status: 0, ms: Math.round(performance.now() - started) });
      throw e;
    }
  };
}
