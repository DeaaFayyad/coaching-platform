import { describe, expect, it } from "vitest";
import { realAccounts, resetProblem } from "../../scripts/demo/guard";
import { DEMO_ACCOUNTS, isDemoEmail } from "../../src/lib/demo/constants";
import { COACH, DEMO_DOMAIN } from "../../scripts/seed/identity";

const ok = {
  DEMO_MODE: "1",
  DEMO_PROJECT_HOST: "demo-project.example.com",
  NEXT_PUBLIC_SUPABASE_URL: "https://demo-project.example.com",
  SUPABASE_SERVICE_ROLE_KEY: "test-only",
};

describe("demo:reset refuses anything that might not be the demo", () => {
  it("runs only when demo mode, the address and the named host all agree", () => {
    expect(resetProblem(ok)).toBeNull();
    expect(resetProblem({ ...ok, DEMO_MODE: undefined })).toMatch(/DEMO_MODE/);
    expect(resetProblem({ ...ok, DEMO_PROJECT_HOST: undefined })).toMatch(/DEMO_PROJECT_HOST/);
    expect(resetProblem({ ...ok, DEMO_PROJECT_HOST: "other.example.com" })).toMatch(/DEMO_PROJECT_HOST/);
    expect(resetProblem({ ...ok, SUPABASE_SERVICE_ROLE_KEY: "" })).toBeTruthy();
    expect(resetProblem({ ...ok, NEXT_PUBLIC_SUPABASE_URL: "not a url" })).toBeTruthy();
  });

  it("counts any account that is not made up", () => {
    expect(realAccounts(["coach.demo@example.com", "newclient@example.com"])).toBe(0);
    expect(realAccounts(["coach.demo@example.com", "person@example.org", undefined])).toBe(2);
  });

  it("signs in the same people the seed makes", () => {
    expect(DEMO_ACCOUNTS.coach).toBe(COACH.email);
    expect(DEMO_ACCOUNTS.client).toBe(`mia.demo@${DEMO_DOMAIN}`);
    expect(Object.values(DEMO_ACCOUNTS).every(isDemoEmail)).toBe(true);
  });
});
