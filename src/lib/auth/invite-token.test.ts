import { describe, expect, it } from "vitest";
import { generateInviteToken, hashInviteToken, inviteExpiry, inviteState } from "./invite-token";

describe("invite tokens", () => {
  it("generates unguessable url-safe tokens and stores only their hash", () => {
    const a = generateInviteToken();
    const b = generateInviteToken();
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes, base64url
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hash).not.toContain(a.token);
    expect(hashInviteToken(a.token)).toBe(a.hash);
  });

  it("expires 14 days out", () => {
    const now = new Date("2026-11-01T00:00:00Z");
    expect(inviteExpiry(now).toISOString()).toBe("2026-11-15T00:00:00.000Z");
  });

  it("derives invite state", () => {
    const now = new Date("2026-11-02T00:00:00Z");
    const base = { accepted_at: null, revoked_at: null, expires_at: "2026-11-10T00:00:00Z" };
    expect(inviteState(base, now)).toBe("pending");
    expect(inviteState({ ...base, accepted_at: "2026-11-01T00:00:00Z" }, now)).toBe("accepted");
    expect(inviteState({ ...base, revoked_at: "2026-11-01T00:00:00Z" }, now)).toBe("revoked");
    expect(inviteState({ ...base, expires_at: "2026-11-01T00:00:00Z" }, now)).toBe("expired");
    // accepted wins over revoked/expired
    expect(inviteState({ accepted_at: "x", revoked_at: "y", expires_at: "2026-01-01T00:00:00Z" }, now)).toBe("accepted");
  });
});
