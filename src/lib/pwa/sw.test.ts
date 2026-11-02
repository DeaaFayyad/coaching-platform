import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { ICONS } from "./icons";

/**
 * Runs the REAL public/sw.js against a fake browser (fake caches, fake network), because its whole promise is about
 * what it refuses to store: pages, API responses and anything off-site (D-101).
 */
const SOURCE = fs.readFileSync(path.resolve(__dirname, "../../../public/sw.js"), "utf8");
const ORIGIN = "https://app.test";
const abs = (u: string) => new URL(u, ORIGIN).href;

type Res = { ok: boolean; type: string; body: string; clone(): Res };
const res = (body: string, over: Partial<Res> = {}): Res => ({ ok: true, type: "basic", body, clone() { return { ...this }; }, ...over });

function boot(network: (url: string) => Promise<Res>) {
  const stores = new Map<string, Map<string, Res>>();
  const open = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name) as Map<string, Res>;
    return { addAll: async (urls: string[]) => void urls.forEach((u) => store.set(abs(u), res(`precached ${u}`))), put: async (req: { url: string } | string, r: Res) => void store.set(typeof req === "string" ? abs(req) : req.url, r), match: async (req: { url: string } | string) => store.get(typeof req === "string" ? abs(req) : req.url) };
  };
  const caches = {
    open: async (n: string) => open(n),
    keys: async () => [...stores.keys()],
    delete: async (n: string) => stores.delete(n),
    match: async (req: { url: string } | string) => {
      for (const s of stores.values()) {
        const hit = s.get(typeof req === "string" ? abs(req) : req.url);
        if (hit) return hit;
      }
      return undefined;
    },
  };
  const handlers: Record<string, ((e: unknown) => void)[]> = {};
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, h: (e: unknown) => void) => void (handlers[type] ??= []).push(h),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
  };
  const fetch = vi.fn(async (req: { url: string }) => network(req.url));
  vm.runInNewContext(SOURCE, { self, caches, fetch, URL, Promise });

  const waitFor = async (type: string) => {
    const waits: Promise<unknown>[] = [];
    handlers[type][0]({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  };
  /** Sends a request through the worker. `undefined` means the worker declined to handle it (the browser does its own thing). */
  const request = async (url: string, over: { method?: string; mode?: string } = {}) => {
    let responded: Promise<Res> | undefined;
    handlers.fetch[0]({ request: { method: over.method ?? "GET", url: abs(url), mode: over.mode ?? "cors" }, respondWith: (p: Promise<Res>) => (responded = p) });
    return responded ? await responded : undefined;
  };
  const storedUrls = () => [...stores.values()].flatMap((s) => [...s.keys()]);
  return { stores, caches, self, fetch, waitFor, request, storedUrls };
}
const online = async (url: string) => res(`network ${url}`);
const offline = async () => Promise.reject(new TypeError("Failed to fetch"));

describe("install and activate", () => {
  it("precaches only the offline page and the icons, then takes over", async () => {
    const w = boot(online);
    await w.waitFor("install");
    expect(w.storedUrls().sort()).toEqual([abs("/icons/icon-192.png"), abs("/icons/icon-512.png"), abs("/offline")].sort());
    expect(w.self.skipWaiting).toHaveBeenCalled();
  });
  it("on activate, deletes caches from older versions and keeps the current one", async () => {
    const w = boot(online);
    await w.waitFor("install");
    await w.caches.open("static-v0");
    await w.caches.open("something-else");
    await w.waitFor("activate");
    expect(await w.caches.keys()).toEqual(["static-v1"]);
    expect(w.self.clients.claim).toHaveBeenCalled();
  });
  it("the precached icons are ones the app actually serves", () => {
    for (const f of ["icon-192.png", "icon-512.png"]) expect(ICONS[f]).toBeDefined();
  });
});

describe("what it leaves alone", () => {
  it.each([
    ["a POST (any mutation)", "/client/food", { method: "POST" }],
    ["a PUT", "/api/anything", { method: "PUT" }],
    ["a DELETE", "/api/anything", { method: "DELETE" }],
  ])("%s", async (_n, url, over) => {
    const w = boot(online);
    expect(await w.request(url, over)).toBeUndefined();
    expect(w.fetch).not.toHaveBeenCalled();
  });

  it.each(["https://abcdefg.supabase.co/rest/v1/clients", "https://abcdefg.supabase.co/storage/v1/object/sign/progress-photos/x.jpg", "https://fonts.googleapis.com/css", "https://api.anthropic.com/v1/messages"])("anything off-site: %s", async (url) => {
    const w = boot(online);
    expect(await w.request(url)).toBeUndefined();
    expect(w.fetch).not.toHaveBeenCalled();
    expect(w.storedUrls()).toEqual([]);
  });

  it.each(["/api/cron/daily", "/auth/callback", "/coach/inbox?_rsc=abc", "/client/food?_rsc=xyz", "/coach/clients/123", "/manifest.webmanifest", "/sw.js"])("data and page-data requests that aren't navigations or static files: %s", async (url) => {
    const w = boot(online);
    expect(await w.request(url, { mode: "cors" })).toBeUndefined();
    expect(w.storedUrls()).toEqual([]);
  });
});

describe("navigations: network first, and never stored", () => {
  it("returns the live page and keeps no copy of it", async () => {
    const w = boot(online);
    await w.waitFor("install");
    const before = w.storedUrls().length;
    const out = await w.request("/client", { mode: "navigate" });
    expect(out?.body).toBe("network https://app.test/client");
    expect(w.storedUrls()).toHaveLength(before);
    expect(w.storedUrls().some((u) => u.endsWith("/client"))).toBe(false);
  });

  it("shows the offline page, and only that, when the network is gone", async () => {
    const w = boot(offline);
    await w.waitFor("install");
    const out = await w.request("/client/food", { mode: "navigate" });
    expect(out?.body).toBe("precached /offline");
  });

  it("never serves a page it saw earlier when offline (a shared phone can't show someone else's data)", async () => {
    let live = true;
    const w = boot(async (u) => (live ? res(`private page for the last user: ${u}`) : Promise.reject(new TypeError("offline"))));
    await w.waitFor("install");
    await w.request("/client", { mode: "navigate" });
    live = false;
    const out = await w.request("/client", { mode: "navigate" });
    expect(out?.body).not.toContain("private page");
    expect(out?.body).toBe("precached /offline");
  });
});

describe("static files: cache first", () => {
  it("fetches a build asset once, then serves it with no network", async () => {
    let live = true;
    const w = boot(async (u) => (live ? res(`asset ${u}`) : Promise.reject(new TypeError("offline"))));
    expect((await w.request("/_next/static/chunks/app.js"))?.body).toBe("asset https://app.test/_next/static/chunks/app.js");
    live = false;
    expect((await w.request("/_next/static/chunks/app.js"))?.body).toBe("asset https://app.test/_next/static/chunks/app.js");
    expect(w.fetch).toHaveBeenCalledTimes(1);
  });

  it("does not keep failed or opaque responses", async () => {
    const w = boot(async () => res("nope", { ok: false }));
    await w.request("/_next/static/missing.js");
    expect(w.storedUrls()).toEqual([]);
    const w2 = boot(async () => res("opaque", { type: "opaque" }));
    await w2.request("/icons/x.png");
    expect(w2.storedUrls()).toEqual([]);
  });
});

describe("the worker's source", () => {
  it("names no auth, API, Supabase or user-data path in its code, so there is nothing to cache by mistake", () => {
    const code = SOURCE.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/supabase|\/api\/|\/auth|\/coach|\/client|token|cookie/i);
  });
});
