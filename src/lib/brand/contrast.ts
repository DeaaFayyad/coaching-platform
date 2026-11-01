/** WCAG 2.x contrast helpers so a coach's brand colour can never make the client UI unreadable. */

export const HEX_RE = /^#[0-9a-fA-F]{6}$/;
export const DEFAULT_BRAND = "#0f766e";

export function isHexColour(value: string): boolean {
  return HEX_RE.test(value);
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Black or white, whichever reads better on `background`. */
export function readableOn(background: string): "#000000" | "#ffffff" {
  return contrastRatio(background, "#ffffff") >= contrastRatio(background, "#000000") ? "#ffffff" : "#000000";
}

/** Falls back to the default brand if the stored value is not a valid #rrggbb colour. */
export function safeBrand(value: string | null | undefined): string {
  return value && isHexColour(value) ? value.toLowerCase() : DEFAULT_BRAND;
}
