import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/brand/contrast";
import { NEUTRALS } from "./neutrals";

const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");

/** The custom properties of a `:root { ... }` or `.dark { ... }` block whose value is a plain #rrggbb. */
function block(selector: string): Record<string, string> {
  const m = new RegExp(`^${selector.replace(".", "\\.")}\\s*\\{([\\s\\S]*?)\\n\\}`, "m").exec(css);
  if (!m) throw new Error(`no ${selector} block in globals.css`);
  const out: Record<string, string> = {};
  for (const [, name, value] of m[1].matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[name] = value.toLowerCase();
  return out;
}

const themes = { light: block(":root"), dark: block(".dark") } as const;

describe("the neutral palette in globals.css and in code are the same", () => {
  for (const theme of ["light", "dark"] as const) {
    it(theme, () => {
      for (const [name, hex] of Object.entries(NEUTRALS[theme])) expect(themes[theme][name], `--${name} (${theme})`).toBe(hex);
    });
  }
});

/** WCAG AA: 4.5:1 for text, 3:1 for icons, rings and other graphics. */
const TEXT = 4.5;
const GRAPHIC = 3;

describe.each(["light", "dark"] as const)("every text and graphic colour is readable (%s)", (theme) => {
  const t = themes[theme];
  const surfaces = ["background", "card", "popover", "muted"] as const;

  it("body text on every surface", () => {
    for (const s of surfaces) expect(contrastRatio(t.foreground, t[s]), `foreground on ${s}`).toBeGreaterThanOrEqual(TEXT);
  });

  it("secondary text on every surface", () => {
    for (const s of surfaces) expect(contrastRatio(t["muted-foreground"], t[s]), `muted-foreground on ${s}`).toBeGreaterThanOrEqual(TEXT);
  });

  it("the brand colour as text and icons, and the label on a filled button", () => {
    for (const s of surfaces) expect(contrastRatio(t.primary, t[s]), `primary on ${s}`).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(t["primary-foreground"], t.primary)).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(t["brand-soft-foreground"], t["brand-soft"])).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(t.ring, t.background)).toBeGreaterThanOrEqual(GRAPHIC);
  });

  it.each(["destructive", "success", "warning", "info"])("%s as text on the page and on cards, and on its own soft background", (role) => {
    expect(contrastRatio(t[role], t.background), `${role} on background`).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(t[role], t.card), `${role} on card`).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(t[`${role}-soft-foreground`], t[`${role}-soft`]), `${role}-soft-foreground on ${role}-soft`).toBeGreaterThanOrEqual(TEXT);
  });

  it("secondary and accent surfaces keep their text readable", () => {
    expect(contrastRatio(t["secondary-foreground"], t.secondary)).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(t["accent-foreground"], t.accent)).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(t["sidebar-foreground"], t.sidebar)).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(t["sidebar-primary-foreground"], t["sidebar-primary"])).toBeGreaterThanOrEqual(TEXT);
  });

  it("the input outline can be seen against the surface it sits on", () => {
    expect(contrastRatio(t.input, t.card)).toBeGreaterThan(1.25);
  });
});

describe("the system is complete", () => {
  it("defines the same tokens for both themes", () => {
    expect(Object.keys(themes.dark).sort()).toEqual(Object.keys(themes.light).sort());
  });
  it("switches every animation off for people who ask for reduced motion", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation-duration: 0\.01ms !important/);
    expect(css).toMatch(/\[data-confetti\][\s\S]*display: none/);
  });
  it("makes numbers tabular for the whole interface", () => {
    expect(css).toMatch(/font-variant-numeric: tabular-nums/);
  });
  it("names a type scale", () => {
    for (const name of ["display", "title", "headline", "body", "caption", "micro", "stat"]) expect(css).toContain(`--text-${name}:`);
  });
});
