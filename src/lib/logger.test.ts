import { describe, expect, it } from "vitest";
import { scrubMeta } from "./logger";

describe("scrubMeta", () => {
  it("keeps ids, counts and codes", () => {
    expect(scrubMeta({ clientId: "7b1c1f0e-0000-4000-8000-000000000001", count: 3, ok: true, code: "42501" })).toEqual({
      clientId: "7b1c1f0e-0000-4000-8000-000000000001",
      count: 3,
      ok: true,
      code: "42501",
    });
  });

  it("drops keys that could carry personal content", () => {
    const out = scrubMeta({
      email: "sam@example.com",
      fullName: "Sam",
      messageBody: "I hurt my knee",
      notes: "x",
      token: "abc",
      goalText: "lose 5kg",
      id: "ok",
    });
    expect(out).toEqual({ id: "ok" });
  });

  it("drops long free-text values even under innocent keys", () => {
    const out = scrubMeta({ detail: "a".repeat(200), short: "fine" });
    expect(out).toEqual({ short: "fine" });
  });

  it("tolerates undefined meta", () => {
    expect(scrubMeta()).toEqual({});
  });
});
