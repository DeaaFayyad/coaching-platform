import { describe, expect, it } from "vitest";
import { buildCsp, newNonce } from "./csp";

const directive = (csp: string, name: string) => (csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "").split(" ").slice(1);
const NONCE = "YWJjZGVmZ2g=";
const prod = (supabaseUrl?: string) => buildCsp({ nonce: NONCE, dev: false, supabaseUrl });

describe("scripts", () => {
  it("run only with this request's nonce (and what those load), never inline or eval, in production", () => {
    const s = directive(prod(), "script-src");
    expect(s).toEqual(["'self'", `'nonce-${NONCE}'`, "'strict-dynamic'"]);
    expect(s).not.toContain("'unsafe-inline'");
    expect(s).not.toContain("'unsafe-eval'");
    expect(s.some((v) => v === "*" || v.startsWith("http") || v === "data:" || v === "blob:")).toBe(false);
  });
  it("development additionally allows eval (React's debugging), and nothing else more", () => {
    const s = directive(buildCsp({ nonce: NONCE, dev: true }), "script-src");
    expect(s).toContain("'unsafe-eval'");
    expect(s).not.toContain("'unsafe-inline'");
  });
});

describe("the rest of the policy", () => {
  const csp = prod("https://abcd.supabase.co");
  it("forbids framing, plugins, other base URLs and other form targets", () => {
    expect(directive(csp, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(csp, "frame-src")).toEqual(["'none'"]);
    expect(directive(csp, "object-src")).toEqual(["'none'"]);
    expect(directive(csp, "base-uri")).toEqual(["'self'"]);
    expect(directive(csp, "form-action")).toEqual(["'self'"]);
    expect(directive(csp, "default-src")).toEqual(["'self'"]);
  });
  it("lets the app talk only to itself and its Supabase project (including realtime)", () => {
    expect(directive(csp, "connect-src")).toEqual(["'self'", "https://abcd.supabase.co", "wss://abcd.supabase.co"]);
    expect(directive(csp, "img-src")).toEqual(["'self'", "blob:", "data:", "https://abcd.supabase.co"]);
    expect(directive(csp, "media-src")).toEqual(["'self'", "blob:", "https://abcd.supabase.co"]);
  });
  it("uses ws:// for a local http Supabase, and tolerates a missing or malformed URL", () => {
    expect(directive(prod("http://127.0.0.1:54321"), "connect-src")).toContain("ws://127.0.0.1:54321");
    for (const bad of [undefined, "", "not a url", "javascript:alert(1)", "ftp://x.example"]) {
      expect(directive(prod(bad), "connect-src"), String(bad)).toEqual(["'self'"]);
    }
  });
  it("upgrades insecure requests in production only (so localhost still works in development)", () => {
    expect(csp).toContain("upgrade-insecure-requests");
    expect(buildCsp({ nonce: NONCE, dev: true })).not.toContain("upgrade-insecure-requests");
  });
  it("lets Mux through only when Mux is the provider", () => {
    for (const name of ["connect-src", "media-src", "img-src"]) expect(directive(csp, name).join(" "), name).not.toContain("mux.com");
    const withMux = buildCsp({ nonce: NONCE, dev: false, supabaseUrl: "https://abcd.supabase.co", mux: true });
    for (const name of ["connect-src", "media-src", "img-src"]) expect(directive(withMux, name), name).toContain("https://*.mux.com");
    expect(directive(withMux, "worker-src")).toEqual(["'self'", "blob:"]);
    expect(directive(withMux, "script-src").join(" ")).not.toContain("mux");
    expect(directive(withMux, "frame-src")).toEqual(["'none'"]);
  });
  it("allows workers and the manifest from this site only", () => {
    expect(directive(csp, "worker-src")).toEqual(["'self'"]);
    expect(directive(csp, "manifest-src")).toEqual(["'self'"]);
  });
});

describe("the nonce", () => {
  it("is fresh each time and safe to put in a header", () => {
    expect(newNonce()).not.toBe(newNonce());
    expect(newNonce()).toMatch(/^[A-Za-z0-9+/=]+$/);
  });
  it.each(["a; script-src *", "x' 'unsafe-inline", "a b", "", "a\nb"])("refuses a nonce that could break out of the directive: %j", (nonce) => {
    expect(() => buildCsp({ nonce, dev: false })).toThrow();
  });
});
