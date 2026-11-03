/**
 * The neutral palette, as #rrggbb. `globals.css` holds the same values (it is what the browser reads); a test fails if the two
 * drift, so the brand-colour maths below always works against the real surfaces.
 */
export const NEUTRALS = {
  light: {
    background: "#f6f7f9",
    card: "#ffffff",
    foreground: "#0f172a",
    muted: "#eff1f5",
    "muted-foreground": "#556070",
    border: "#e2e6ec",
  },
  dark: {
    background: "#0a0e15",
    card: "#121824",
    foreground: "#eef2f7",
    muted: "#1a2231",
    "muted-foreground": "#99a5b8",
    border: "#232d3f",
  },
} as const;

export type Theme = keyof typeof NEUTRALS;
