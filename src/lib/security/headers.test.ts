import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

const rules = async () => (await nextConfig.headers?.()) ?? [];
const valueOf = (headers: { key: string; value: string }[], key: string) => headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;

describe("response headers", () => {
  it("every page gets the baseline protections", async () => {
    const all = (await rules()).find((r) => r.source === "/:path*")?.headers ?? [];
    expect(valueOf(all, "X-Content-Type-Options")).toBe("nosniff");
    expect(valueOf(all, "X-Frame-Options")).toBe("DENY");
    expect(valueOf(all, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(valueOf(all, "Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(valueOf(all, "X-Robots-Tag")).toMatch(/noindex/);
  });
  it("limits browser features: camera, microphone and screen capture on this site only (recording), nothing else", async () => {
    const policy = valueOf((await rules()).find((r) => r.source === "/:path*")?.headers ?? [], "Permissions-Policy") ?? "";
    for (const f of ["camera", "microphone", "display-capture"]) expect(policy).toContain(`${f}=(self)`);
    for (const f of ["geolocation", "payment", "usb"]) expect(policy).toContain(`${f}=()`);
  });
  it("the service worker is never cached and runs under its own strict policy", async () => {
    const sw = (await rules()).find((r) => r.source === "/sw.js")?.headers ?? [];
    expect(valueOf(sw, "Cache-Control")).toMatch(/no-store/);
    expect(valueOf(sw, "Content-Security-Policy")).toBe("default-src 'self'; script-src 'self'");
    expect(valueOf(sw, "Content-Type")).toMatch(/javascript/);
  });
  it("hides the framework banner", () => expect(nextConfig.poweredByHeader).toBe(false));
});
