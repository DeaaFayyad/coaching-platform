import { ensureContrast, mix, readableOn } from "@/lib/design/color";
import { NEUTRALS, type Theme } from "@/lib/design/neutrals";
import { safeBrand } from "./contrast";

/**
 * Turns a coach's brand colour into the colour roles the whole interface uses, for one theme. Whatever colour was picked, text
 * and icons in it read at 4.5:1 or better on every surface they sit on, and the label on a filled button reads at 4.5:1:
 *
 *   brand             the colour as chosen, for logos and decoration only (never text)
 *   primary           the brand colour moved just far enough to be readable as text and icons (links, rings, fills)
 *   primaryForeground black or white, whichever reads on `primary`
 *   soft              a gentle tint of the brand for chips and highlighted cards
 *   softForeground    text on `soft`
 */
export interface BrandRoles {
  brand: string;
  primary: string;
  primaryForeground: string;
  soft: string;
  softForeground: string;
  ring: string;
}

export function brandRoles(input: string | null | undefined, theme: Theme): BrandRoles {
  const brand = safeBrand(input);
  const n = NEUTRALS[theme];
  const primary = ensureContrast(brand, [n.background, n.card, n.muted], 4.5);
  const soft = mix(n.card, primary, theme === "light" ? 0.1 : 0.18);
  return {
    brand,
    primary,
    primaryForeground: readableOn(primary),
    soft,
    softForeground: ensureContrast(primary, [soft], 4.5),
    ring: primary,
  };
}

const vars = (r: BrandRoles) =>
  `--brand:${r.brand};--primary:${r.primary};--primary-foreground:${r.primaryForeground};--ring:${r.ring};--brand-soft:${r.soft};--brand-soft-foreground:${r.softForeground};--sidebar-primary:${r.primary};--sidebar-primary-foreground:${r.primaryForeground};`;

/**
 * CSS that sets the roles under `.brand-scope`, for both themes. The colour is validated to #rrggbb first, so nothing but a
 * colour can reach the style sheet.
 */
export function brandCss(input: string | null | undefined): string {
  return `.brand-scope{${vars(brandRoles(input, "light"))}}.dark .brand-scope{${vars(brandRoles(input, "dark"))}}`;
}
