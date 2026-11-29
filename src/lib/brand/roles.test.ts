import { describe, expect, it } from "vitest";
import { contrastRatio, DEFAULT_BRAND } from "./contrast";
import { brandCss, brandRoles } from "./roles";
import { NEUTRALS } from "@/lib/design/neutrals";

/** Colours a coach might pick, including the awkward ones: very light, very dark, saturated mid-tones, and near-neutral. */
const BRANDS = ["#0f766e", "#2563eb", "#dc2626", "#f59e0b", "#7c3aed", "#10b981", "#ec4899", "#fde047", "#ffffff", "#000000", "#111827", "#9ca3af", "#facc15", "#06b6d4", "#84cc16", "#be123c", "#1e3a8a", "#fef08a"];

describe.each(["light", "dark"] as const)("brand colour roles (%s)", (theme) => {
  const n = NEUTRALS[theme];
  it.each(BRANDS)("%s is readable as text, icons and a button fill", (hex) => {
    const r = brandRoles(hex, theme);
    for (const surface of [n.background, n.card, n.muted]) expect(contrastRatio(r.primary, surface), `primary on ${surface}`).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(r.primaryForeground, r.primary), "label on filled button").toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(r.softForeground, r.soft), "text on the soft tint").toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(r.ring, n.background), "focus ring").toBeGreaterThanOrEqual(3);
    for (const c of [r.brand, r.primary, r.primaryForeground, r.soft, r.softForeground, r.ring]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });

  it.each(BRANDS)("%s stays readable while a filled button is hovered", (hex) => {
    // The hover is brightness(0.92) on the whole button, which scales the label and the fill alike.
    const hovered = (c: string) => `#${[1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.92).toString(16).padStart(2, "0")).join("")}`;
    const r = brandRoles(hex, theme);
    expect(contrastRatio(hovered(r.primaryForeground), hovered(r.primary))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps a colour that already reads well exactly as the coach chose it", () => {
    expect(brandRoles("#1e3a8a", "light").primary).toBe("#1e3a8a");
  });
});

describe("brandCss", () => {
  it("sets the roles for both themes under .brand-scope", () => {
    const css = brandCss("#2563eb");
    expect(css).toMatch(/^\.brand-scope\{--brand:#2563eb;--primary:#[0-9a-f]{6};/);
    expect(css).toContain(".dark .brand-scope{");
  });
  it("can only ever emit a colour: anything else falls back to the default brand", () => {
    for (const evil of ["red;}body{display:none", "url(javascript:1)", "#12345", "</style><script>", null, undefined, ""]) {
      const css = brandCss(evil as string | null | undefined);
      expect(css).toContain(`--brand:${DEFAULT_BRAND}`);
      expect(css).not.toMatch(/[<>]|url\(|display/);
    }
  });
});
