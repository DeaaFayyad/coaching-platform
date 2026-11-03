import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
const state = { failOn: "" as string, authErrors: [] as ({ status: number } | null)[] };
const store = new Map<string, Set<string>>(); // bucket -> object paths

const bucketApi = (bucket: string) => ({
  async list(prefix: string, { limit, offset }: { limit: number; offset: number }) {
    if (state.failOn === "list") return { data: null, error: { message: "boom" } };
    const names = new Map<string, boolean>(); // child name -> is a file
    for (const p of store.get(bucket) ?? []) {
      if (!p.startsWith(`${prefix}/`)) continue;
      const rest = p.slice(prefix.length + 1).split("/");
      names.set(rest[0], rest.length === 1);
    }
    const page = [...names].sort(([a], [b]) => a.localeCompare(b)).slice(offset, offset + limit);
    return { data: page.map(([name, isFile]) => ({ name, id: isFile ? `id-${name}` : null })), error: null };
  },
  async remove(paths: string[]) {
    calls.push(`remove:${bucket}:${paths.length}`);
    if (state.failOn === "remove") return { error: { message: "boom" } };
    for (const p of paths) store.get(bucket)?.delete(p);
    return { error: null };
  },
});

const table = (name: string) => {
  const q = {
    delete: () => q,
    eq: () => q,
    like: () => q,
    then: (resolve: (v: unknown) => unknown) => {
      calls.push(`delete:${name}`);
      return Promise.resolve({ error: state.failOn === name ? { message: "boom" } : null }).then(resolve);
    },
  };
  return q;
};

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: { from: bucketApi },
    from: table,
    auth: { admin: { deleteUser: async () => (calls.push("auth.deleteUser"), { error: state.authErrors.shift() ?? null }) } },
  }),
}));
vi.mock("@/lib/notifications/service", () => ({ createNotification: async (to: string, c: { type: string }) => (calls.push(`notify:${to}:${c.type}`), true) }));

import { CLIENT_BUCKETS, deleteClientAccount, LoginNotClosedError, purgeClientFiles } from "./delete";

const CLIENT = "11111111-2222-4333-8444-555555555555";
const OTHER = "99999999-2222-4333-8444-555555555555";
const input = { clientId: CLIENT, profileId: "p-1", coachId: "coach-1", clientName: "Jo Citizen" };

const seedFiles = () => {
  store.clear();
  store.set("progress-photos", new Set([`${CLIENT}/a.jpg`, `${CLIENT}/2026/b.jpg`, `${CLIENT}/2026/10/c.jpg`, `${OTHER}/keep.jpg`]));
  store.set("message-attachments", new Set([`${CLIENT}/t1/x.jpg`, `${OTHER}/t2/keep.jpg`]));
  // Workout photos and videos live two folders deep: <client>/<session>/<file>.
  store.set("session-media", new Set([`${CLIENT}/s1/m1.mp4`, `${CLIENT}/s1/m1-thumb.jpg`, `${OTHER}/s9/keep.mp4`]));
  // Answers to a coach's requests: <client>/<request>/<file>.
  store.set("request-media", new Set([`${CLIENT}/r1/a1.mp4`, `${CLIENT}/r1/a1-thumb.jpg`, `${OTHER}/r9/keep.mp4`]));
};

beforeEach(() => {
  calls.length = 0;
  state.failOn = "";
  state.authErrors = [];
  seedFiles();
});

describe("purgeClientFiles", () => {
  it("removes everything under the client's folder in every client bucket, however deeply nested, and nobody else's", async () => {
    expect(CLIENT_BUCKETS).toEqual(["progress-photos", "message-attachments", "session-media", "request-media"]);
    const n = await purgeClientFiles({ from: bucketApi }, CLIENT);
    expect(n).toBe(8);
    expect([...store.get("progress-photos")!]).toEqual([`${OTHER}/keep.jpg`]);
    expect([...store.get("message-attachments")!]).toEqual([`${OTHER}/t2/keep.jpg`]);
    expect([...store.get("session-media")!]).toEqual([`${OTHER}/s9/keep.mp4`]);
    expect([...store.get("request-media")!]).toEqual([`${OTHER}/r9/keep.mp4`]);
  });

  it("pages through a folder with more files than one page holds", async () => {
    store.set("progress-photos", new Set(Array.from({ length: 250 }, (_, i) => `${CLIENT}/f${String(i).padStart(3, "0")}.jpg`)));
    expect(await purgeClientFiles({ from: bucketApi }, CLIENT)).toBe(250 + 1 + 2 + 2);
    expect(store.get("progress-photos")!.size).toBe(0);
  });

  it("refuses an empty or non-id prefix, which would list a whole bucket", async () => {
    for (const bad of ["", "/", "..", "abc", `${CLIENT}/..`, "*"]) await expect(purgeClientFiles({ from: bucketApi }, bad)).rejects.toThrow(/refusing/);
    expect(store.get("progress-photos")!.size).toBe(4);
    expect(calls).toEqual([]);
  });

  it("fails loudly if a listing or a removal fails", async () => {
    state.failOn = "list";
    await expect(purgeClientFiles({ from: bucketApi }, CLIENT)).rejects.toThrow(/list/);
    state.failOn = "remove";
    await expect(purgeClientFiles({ from: bucketApi }, CLIENT)).rejects.toThrow(/remove/);
  });
});

describe("deleteClientAccount", () => {
  it("deletes files, then the client's rows, then the login, then tells the coach", async () => {
    await deleteClientAccount(input);
    const order = calls.filter((c) => !c.startsWith("remove:"));
    expect(order).toEqual(["delete:notifications", "delete:clients", "auth.deleteUser", "notify:coach-1:client_left"]);
    expect(calls.findIndex((c) => c.startsWith("remove:"))).toBeLessThan(calls.indexOf("delete:clients"));
    expect(calls.indexOf("delete:clients")).toBeLessThan(calls.indexOf("auth.deleteUser"));
  });

  it("stops before touching any rows or the login if files can't be removed, so it can simply be retried", async () => {
    state.failOn = "remove";
    await expect(deleteClientAccount(input)).rejects.toThrow();
    expect(calls).not.toContain("delete:clients");
    expect(calls).not.toContain("auth.deleteUser");
    expect(calls.some((c) => c.startsWith("notify:"))).toBe(false);
  });

  it("does not delete the login (which would orphan the data) if the client rows can't be deleted", async () => {
    state.failOn = "clients";
    await expect(deleteClientAccount(input)).rejects.toThrow();
    expect(calls).not.toContain("auth.deleteUser");
  });

  it("retries closing the login once, and treats a login that's already gone as done", async () => {
    state.authErrors = [{ status: 500 }, null];
    await deleteClientAccount(input);
    expect(calls.filter((c) => c === "auth.deleteUser")).toHaveLength(2);
    calls.length = 0;
    state.authErrors = [{ status: 404 }];
    await deleteClientAccount(input);
    expect(calls).toContain("notify:coach-1:client_left");
  });

  it("says so, rather than reporting success, when the login can't be closed", async () => {
    state.authErrors = [{ status: 500 }, { status: 500 }];
    await expect(deleteClientAccount(input)).rejects.toBeInstanceOf(LoginNotClosedError);
    expect(calls.some((c) => c.startsWith("notify:"))).toBe(false);
  });
});
