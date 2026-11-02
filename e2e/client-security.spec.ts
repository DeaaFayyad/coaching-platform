import { expect, test } from "@playwright/test";
import { CLIENT_EMAIL, NEEDS_SEED, PASSWORD, logIn } from "./helpers";

test.describe("signed out", () => {
  test("protected pages send visitors to log in, and every response carries the hardening headers", async ({ request, page }) => {
    for (const path of ["/coach", "/coach/inbox", "/client", "/client/account/export"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect([302, 303, 307, 308], path).toContain(res.status());
      expect(res.headers()["location"], path).toContain("/login");
    }

    const res = await page.goto("/login");
    const h = res!.headers();
    const csp = h["content-security-policy"] ?? "";
    expect(csp).toMatch(/script-src [^;]*'nonce-[A-Za-z0-9+/=]+'/);
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBeTruthy();
  });

  test("the app is installable: a manifest with icons, a service worker that is never cached, and an offline page", async ({ request, page }) => {
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);
    expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
    for (const icon of manifest.icons as { src: string }[]) {
      const res = await request.get(icon.src);
      expect(res.status(), icon.src).toBe(200);
      expect(res.headers()["content-type"], icon.src).toContain("image/png");
    }

    const sw = await request.get("/sw.js");
    expect(sw.headers()["content-type"]).toContain("javascript");
    expect(sw.headers()["cache-control"]).toContain("no-store");

    await page.goto("/offline");
    await expect(page.getByRole("heading", { name: "You're offline", level: 1 })).toBeVisible();
  });
});

test.describe("signed in as a client", () => {
  test.skip(!PASSWORD, NEEDS_SEED);

  test("a client cannot open the coach's screens", async ({ page }) => {
    await logIn(page, CLIENT_EMAIL);
    for (const path of ["/coach", "/coach/inbox", "/coach/clients"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/client(\/|$)/);
    }
  });
});
