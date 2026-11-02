import { describe, expect, it } from "vitest";
import { deliveryFromProvider, deliveryMessage } from "./delivery";

describe("invite delivery", () => {
  it("maps what the email provider said to a state", () => {
    expect(deliveryFromProvider({ ok: true })).toEqual({ delivery: "sent", detail: null });
    expect(deliveryFromProvider({ ok: false, reason: "no_email_provider_configured" })).toEqual({ delivery: "not_configured", detail: null });
    expect(deliveryFromProvider({ ok: false, reason: "validation_error" })).toEqual({ delivery: "failed", detail: "validation_error" });
  });

  it("keeps a stored reason short enough for its column", () => {
    expect(deliveryFromProvider({ ok: false, reason: "x".repeat(500) }).detail?.length).toBe(80);
  });

  it("tells the coach what to do, in plain words", () => {
    expect(deliveryMessage("sent", null, "mia@example.com")).toContain("mia@example.com");
    expect(deliveryMessage("not_configured", null)).toMatch(/share the link/i);
    expect(deliveryMessage("link_only", null)).toMatch(/no email was sent/i);
    expect(deliveryMessage("failed", "rate_limit_exceeded")).toMatch(/rate limiting/);
    expect(deliveryMessage("failed", "invalid_api_key")).toContain("RESEND_API_KEY");
    expect(deliveryMessage("failed", "validation_error")).toContain("EMAIL_FROM");
    expect(deliveryMessage("failed", "something_new")).toContain("something_new");
    expect(deliveryMessage(null, null)).toBe("");
  });

  it("never puts an address into the stored detail or the hint for a failure", () => {
    const failed = deliveryMessage("failed", "validation_error", "mia@example.com");
    expect(failed).not.toContain("mia@example.com");
  });
});
