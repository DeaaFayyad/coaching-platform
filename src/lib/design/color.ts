import { contrastRatio, readableOn } from "@/lib/brand/contrast";

/** Small colour maths for the design system: everything is #rrggbb, and every choice is checked against WCAG contrast. */

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const toHex = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, "0");

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgbToHex = (r: number, g: number, b: number) => `#${toHex(r)}${toHex(g)}${toHex(b)}`;

export function hexToHsl(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
}

/** `t` of the way from `a` to `b` (0 = a, 1 = b), in sRGB. */
export function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

/**
 * Nudges `fg` lighter or darker (keeping its hue) until it reads at `min` against every background given. Moves away from the
 * background: darker on light surfaces, lighter on dark ones. Returns the colour unchanged if it already passes.
 */
export function ensureContrast(fg: string, backgrounds: string[], min: number): string {
  const worst = (c: string) => Math.min(...backgrounds.map((bg) => contrastRatio(c, bg)));
  if (worst(fg) >= min) return fg;
  const [h, s, l] = hexToHsl(fg);
  const bgLight = backgrounds.reduce((n, bg) => n + hexToHsl(bg)[2], 0) / backgrounds.length;
  const dir = bgLight > 0.5 ? -1 : 1;
  for (let step = 1; step <= 100; step++) {
    const next = hslToHex(h, s, clamp(l + (dir * step) / 100, 0, 1));
    if (worst(next) >= min) return next;
  }
  return dir === 1 ? "#ffffff" : "#000000";
}

export { contrastRatio, readableOn };
