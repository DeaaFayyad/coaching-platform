import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DEMO_ACCOUNTS, DEMO_UPLOADS, isDemoEmail } from "./constants";
import { DEMO_BLOCKED, DEMO_CATEGORY_NAMES, demoCategory, demoSizeProblem } from "./policy";
import { takeInMemory, visitorKey } from "./rate-limit";

const rpc = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }) }));

const actionsDir = join(process.cwd(), "src/lib/actions");
const actionNames = new Set(
  readdirSync(actionsDir)
    .filter((f) => f.endsWith(".ts"))
    .flatMap((f) => [...readFileSync(join(actionsDir, f), "utf8").matchAll(/\b(?:formAction|jsonAction)\s*(?:<[^(]*?>)?\(\s*"([A-Za-z]+)"/g)].map((m) => m[1])),
);

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: true, error: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const fakeServer = () => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only-service-key-0123456789");
};

describe("the public demo's rules", () => {
  it("only names actions that exist, so a rename cannot quietly unblock one", () => {
    expect(actionNames.size).toBeGreaterThan(150);
    const unknown = [...Object.keys(DEMO_BLOCKED), ...DEMO_CATEGORY_NAMES].filter((n) => !actionNames.has(n));
    expect(unknown).toEqual([]);
  });

  it("blocks sign-up, passwords, invites and account deletion", () => {
    for (const name of ["login", "signup", "onboarding", "requestPasswordReset", "updatePassword", "changePassword", "deleteMyAccount", "addClient", "resendInvite", "createInviteLink", "acceptInvite"]) {
      expect(DEMO_BLOCKED[name], name).toBeTruthy();
    }
    expect(DEMO_BLOCKED.demoSignIn).toBeUndefined();
  });

  it("puts sign-ins, AI, video and uploads in their own tighter limits", () => {
    expect(demoCategory("demoSignIn")).toBe("signin");
    expect(demoCategory("draftReply")).toBe("ai");
    expect(demoCategory("beginVideoUpload")).toBe("video");
    expect(demoCategory("logHabit")).toBe("write");
  });

  it("refuses large uploads", () => {
    expect(demoSizeProblem("beginVideoUpload", { bytes: DEMO_UPLOADS.recordingBytes + 1, duration_s: 10 })).toMatch(/25 MB/);
    expect(demoSizeProblem("beginVideoUpload", { bytes: 100, duration_s: DEMO_UPLOADS.coachRecordingSeconds + 60 })).toMatch(/2 minutes/);
    expect(demoSizeProblem("beginMediaUpload", { bytes: DEMO_UPLOADS.mediaBytes + 1 })).toMatch(/10 MB/);
    expect(demoSizeProblem("beginMediaUpload", { bytes: 100 })).toBeNull();
    expect(demoSizeProblem("logHabit", { bytes: 10 ** 9 })).toBeNull();
  });

  it("treats only seeded demo addresses as demo people", () => {
    expect(Object.values(DEMO_ACCOUNTS).every(isDemoEmail)).toBe(true);
    for (const other of ["someone@example.com", "coach.demo@example.com.au", "coach.demo@example.org", "a+b.demo@example.com", "", null, undefined]) expect(isDemoEmail(other)).toBe(false);
  });

  it("counts per window, and never stores an address", () => {
    const at = (s: number) => s * 1000;
    expect([0, 1, 2].map((s) => takeInMemory("t", 2, 60, at(s)))).toEqual([true, true, false]);
    expect(takeInMemory("t", 2, 60, at(61))).toBe(true);
    expect(visitorKey("203.0.113.9", "secret")).not.toContain("203");
    expect(visitorKey("203.0.113.9", "secret")).not.toBe(visitorKey("203.0.113.10", "secret"));
  });

  it("forces the stand-in providers and drops every outside key", async () => {
    fakeServer();
    for (const [k, v] of Object.entries({ DEMO_MODE: "1", AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "x-test", VIDEO_PROVIDER: "mux", MUX_TOKEN_ID: "x-test", MUX_TOKEN_SECRET: "x-test", RESEND_API_KEY: "x-test", STT_PROVIDER: "assemblyai", ASSEMBLYAI_API_KEY: "x-test" })) vi.stubEnv(k, v);
    const env = (await import("@/lib/env.server")).getServerEnv();
    expect(env).toMatchObject({ AI_PROVIDER: "mock", VIDEO_PROVIDER: "mock", STT_PROVIDER: "mock" });
    expect([env.ANTHROPIC_API_KEY, env.MUX_TOKEN_ID, env.MUX_TOKEN_SECRET, env.RESEND_API_KEY, env.ASSEMBLYAI_API_KEY]).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});

describe("the gate on every server action", () => {
  const run = async (name: string) => {
    const { formAction } = await import("@/lib/actions/safe-action");
    const handler = vi.fn(async () => undefined);
    const result = await formAction(name, z.object({}), handler)({ status: "idle" }, new FormData());
    return { result, ran: handler.mock.calls.length > 0 };
  };

  it("does nothing outside the demo", async () => {
    vi.stubEnv("DEMO_MODE", "");
    expect(await run("signup")).toMatchObject({ ran: true, result: { status: "success" } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a blocked action before it runs", async () => {
    fakeServer();
    vi.stubEnv("DEMO_MODE", "1");
    expect(await run("signup")).toMatchObject({ ran: false, result: { status: "error", message: DEMO_BLOCKED.signup } });
  });

  it("counts AI use in the database, by a hashed visitor, and stops when over", async () => {
    fakeServer();
    vi.stubEnv("DEMO_MODE", "1");
    expect(await run("draftReply")).toMatchObject({ ran: true });
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["take_demo_rate_limit", "take_demo_rate_limit"]);
    expect(JSON.stringify(rpc.mock.calls)).not.toContain("203.0.113.9");

    rpc.mockResolvedValue({ data: false, error: null });
    expect(await run("draftReply")).toMatchObject({ ran: false, result: { message: expect.stringContaining("busy") } });
  });

  it("still limits when the database cannot be asked", async () => {
    fakeServer();
    vi.stubEnv("DEMO_MODE", "1");
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    const results = [];
    for (let i = 0; i < 7; i++) results.push((await run("beginVideoUpload")).ran);
    expect(results).toEqual([true, true, true, true, true, true, false]);
  });
});
