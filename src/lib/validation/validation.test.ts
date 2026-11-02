import { describe, expect, it } from "vitest";
import { acceptInviteSchema, loginSchema, resetPasswordSchema, signupSchema } from "./auth";
import { changePasswordSchema, updateProfileSchema } from "./account";
import { createClientSchema, clientPrivateSchema } from "./clients";
import { isPlausibleLogDate, parseTags, safeNextPath } from "./common";

describe("parseTags", () => {
  it("trims, drops blanks and de-duplicates case-insensitively while keeping order", () => {
    expect(parseTags(" vip, knee ,VIP,, ")).toEqual(["vip", "knee"]);
    expect(parseTags(["a", "A", " b "])).toEqual(["a", "b"]);
    expect(parseTags("")).toEqual([]);
  });
});

describe("safeNextPath", () => {
  it("allows in-app paths", () => {
    expect(safeNextPath("/coach/clients?x=1", "/coach")).toBe("/coach/clients?x=1");
    expect(safeNextPath("/client", "/client")).toBe("/client");
  });

  it("blocks open redirects and unknown areas", () => {
    for (const bad of ["//evil.com", "https://evil.com", "/\\evil.com", "javascript:alert(1)", "/admin", "/coachx", ""]) {
      expect(safeNextPath(bad, "/home"), bad).toBe("/home");
    }
    expect(safeNextPath(null, "/home")).toBe("/home");
  });

  it("does not send a client into the coach area (or the reverse)", () => {
    expect(safeNextPath("/coach/clients", "/client", "client")).toBe("/client");
    expect(safeNextPath("/client/account", "/coach", "coach")).toBe("/coach");
  });
});

describe("auth schemas", () => {
  it("normalises email on login", () => {
    const r = loginSchema.parse({ email: "  Sam@Example.COM ", password: "x" });
    expect(r.email).toBe("sam@example.com");
  });

  it("requires a strong enough password and a name on signup", () => {
    expect(signupSchema.safeParse({ full_name: "Sam", email: "sam@example.com", password: "short" }).success).toBe(false);
    expect(signupSchema.safeParse({ full_name: "", email: "sam@example.com", password: "long-enough-pw" }).success).toBe(false);
    const ok = signupSchema.parse({ full_name: "Sam", business_name: "", email: "sam@example.com", password: "long-enough-pw" });
    expect(ok.business_name).toBeUndefined();
  });

  it("requires matching passwords on reset", () => {
    expect(resetPasswordSchema.safeParse({ password: "long-enough-pw", confirm: "different-pw!" }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ password: "long-enough-pw", confirm: "long-enough-pw" }).success).toBe(true);
  });

  it("requires explicit consent to accept an invite", () => {
    const token = "a".repeat(43);
    expect(acceptInviteSchema.safeParse({ token, password: "long-enough-pw" }).success).toBe(false);
    expect(acceptInviteSchema.safeParse({ token, password: "long-enough-pw", consent: "on" }).success).toBe(true);
  });
});

describe("client schemas", () => {
  it("accepts a typical form submission and applies defaults", () => {
    const r = createClientSchema.parse({
      full_name: "Alex Nguyen",
      email: "Alex@Example.com",
      goal_text: "",
      goal_type: "lose",
      start_date: "2026-11-03",
      height_cm: "172.5",
      tags: "vip, shoulder",
    });
    expect(r).toMatchObject({ email: "alex@example.com", goal_type: "lose", height_cm: 172.5, tags: ["vip", "shoulder"] });
    expect(r.goal_text).toBeUndefined();
  });

  it("defaults goal type and tags when omitted", () => {
    const r = createClientSchema.parse({ full_name: "Alex", email: "a@example.com" });
    expect(r.goal_type).toBe("maintain");
    expect(r.tags).toEqual([]);
    expect(r.start_date).toBeUndefined();
  });

  it("rejects impossible dates and heights", () => {
    expect(createClientSchema.safeParse({ full_name: "A", email: "a@example.com", start_date: "2026-02-30" }).success).toBe(false);
    expect(createClientSchema.safeParse({ full_name: "A", email: "a@example.com", height_cm: "5" }).success).toBe(false);
  });

  it("validates coach-private data", () => {
    const id = "7b1c1f0e-0000-4000-8000-000000000001";
    expect(clientPrivateSchema.safeParse({ client_id: id, notes: "", tags: "", renewal_date: "" }).success).toBe(true);
    expect(clientPrivateSchema.safeParse({ client_id: "nope", notes: "", tags: "" }).success).toBe(false);
    expect(clientPrivateSchema.safeParse({ client_id: id, notes: "x".repeat(20001), tags: "" }).success).toBe(false);
  });
});

describe("isPlausibleLogDate", () => {
  it("allows today, a day of timezone slack, and up to a year back", () => {
    expect(isPlausibleLogDate("2026-11-02", "2026-11-02")).toBe(true);
    expect(isPlausibleLogDate("2026-11-03", "2026-11-02")).toBe(true);
    expect(isPlausibleLogDate("2025-11-02", "2026-11-02")).toBe(true);
  });

  it("rejects the future and the distant past", () => {
    expect(isPlausibleLogDate("2026-11-04", "2026-11-02")).toBe(false);
    expect(isPlausibleLogDate("2025-11-01", "2026-11-02")).toBe(false);
  });
});

describe("account forms", () => {
  const profile = { full_name: "Mia Thompson", timezone: "Australia/Sydney" };

  it("reads the email-summary checkbox: ticked is 'on', unticked sends nothing", () => {
    expect(updateProfileSchema.parse({ ...profile, email_summary: "on" }).email_summary).toBe(true);
    expect(updateProfileSchema.parse(profile).email_summary).toBe(false);
    expect(updateProfileSchema.parse({ ...profile, email_summary: "off" }).email_summary).toBe(false);
  });

  it("changes a password only when the two entries match and it is long enough", () => {
    expect(changePasswordSchema.safeParse({ password: "correct horse battery", confirm: "correct horse battery" }).success).toBe(true);
    expect(changePasswordSchema.safeParse({ password: "correct horse battery", confirm: "something else" }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ password: "short", confirm: "short" }).success).toBe(false);
  });
});
