import { describe, expect, it } from "vitest";
import { describeRequest, instrumentedFetch } from "./perf";

describe("describeRequest", () => {
  it("names the endpoint and drops everything after it", () => {
    expect(describeRequest("https://abc.supabase.co/rest/v1/check_ins?select=id&client_id=eq.9c1d&order=due_on.desc")).toBe("rest/check_ins");
    expect(describeRequest("https://abc.supabase.co/rest/v1/rpc/nutrition_day_totals")).toBe("rpc/nutrition_day_totals");
    expect(describeRequest("https://abc.supabase.co/auth/v1/user")).toBe("auth/user");
    expect(describeRequest("https://abc.supabase.co/storage/v1/object/sign/progress-photos/abc/def.jpg?token=secret")).toBe("storage/progress-photos");
    expect(describeRequest("https://abc.supabase.co/storage/v1/object/progress-photos/abc/def.jpg")).toBe("storage/progress-photos");
  });
  it("never carries a query string, an id or a token", () => {
    const d = describeRequest("https://abc.supabase.co/rest/v1/messages?body=ilike.*secret*&client_id=eq.123e4567-e89b-12d3-a456-426614174000");
    expect(d).toBe("rest/messages");
    expect(d).not.toMatch(/secret|123e4567|body/);
  });
  it("copes with nonsense", () => {
    expect(describeRequest("not a url")).toBe("unknown");
  });
});

describe("instrumentedFetch", () => {
  it("reports each call once and returns the response untouched", async () => {
    const seen: unknown[] = [];
    const res = new Response("{}", { status: 200 });
    const f = instrumentedFetch((async () => res) as typeof fetch, (m) => seen.push(m));
    expect(await f("https://abc.supabase.co/rest/v1/habits?x=1", { method: "POST" })).toBe(res);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ op: "POST rest/habits", status: 200 });
    expect(typeof (seen[0] as { ms: number }).ms).toBe("number");
  });
  it("reports a failed call and rethrows", async () => {
    const seen: unknown[] = [];
    const f = instrumentedFetch((async () => { throw new Error("offline"); }) as typeof fetch, (m) => seen.push(m));
    await expect(f("https://abc.supabase.co/auth/v1/user")).rejects.toThrow("offline");
    expect(seen[0]).toMatchObject({ op: "GET auth/user", status: 0 });
  });
});
