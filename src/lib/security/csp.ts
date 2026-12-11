/**
 * The Content Security Policy, built fresh for every request (D-102). Scripts may only run if they carry this
 * request's random nonce (and the scripts those load, via 'strict-dynamic'), so injected markup can't execute. In
 * production there is no 'unsafe-inline' or 'unsafe-eval' for scripts. Styles allow inline because React sets style
 * attributes (brand colour, safe-area insets, progress bars) and a style can't run code. Connections are limited to
 * this site and the Supabase project; nothing may frame the app; plugins are off.
 */
export interface CspOptions {
  nonce: string;
  /** Development needs 'unsafe-eval' (React's error overlay) and websockets for hot reload. */
  dev: boolean;
  /** The Supabase project URL (REST, auth, storage, realtime). */
  supabaseUrl?: string | null;
  /** Mux is the video provider: let its streams, pictures and uploads through (and nothing else's). */
  mux?: boolean;
}

/** Streams and thumbnails come from mux.com; direct uploads go to its upload hosts, some of which are on Google's storage. */
const MUX_MEDIA = "https://*.mux.com";
const MUX_UPLOADS = ["https://*.mux.com", "https://storage.googleapis.com"];

/** Base64 of a UUID: long, random and free of anything that could end a directive. */
export const newNonce = (): string => Buffer.from(crypto.randomUUID()).toString("base64");

function supabaseOrigins(url: string | null | undefined): { http: string; socket: string } | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return { http: u.origin, socket: `${u.protocol === "https:" ? "wss" : "ws"}://${u.host}` };
  } catch {
    return null;
  }
}

export function buildCsp({ nonce, dev, supabaseUrl, mux }: CspOptions): string {
  if (!/^[A-Za-z0-9+/=]+$/.test(nonce)) throw new Error("Invalid CSP nonce");
  const sb = supabaseOrigins(supabaseUrl);
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "blob:", "data:", ...(sb ? [sb.http] : []), ...(mux ? [MUX_MEDIA] : [])]],
    // Workout videos play from signed links to our own storage (and from the phone's own recording before it uploads).
    ["media-src", ["'self'", "blob:", ...(sb ? [sb.http] : []), ...(mux ? [MUX_MEDIA] : [])]],
    ["font-src", ["'self'"]],
    ["connect-src", ["'self'", ...(sb ? [sb.http, sb.socket] : []), ...(mux ? MUX_UPLOADS : []), ...(dev ? ["ws:", "wss:"] : [])]],
    // hls.js, which plays Mux streams outside Safari, does its unpacking in a worker it makes from a blob.
    ["worker-src", ["'self'", ...(mux ? ["blob:"] : [])]],
    ["manifest-src", ["'self'"]],
    ["frame-src", ["'none'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];
  const parts = directives.map(([name, values]) => `${name} ${values.join(" ")}`);
  if (!dev) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}
