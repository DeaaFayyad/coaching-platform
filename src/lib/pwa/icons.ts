/** The generated app icons (served from /icons/<file>). Pure data, so the manifest, the route and the tests agree. */
export interface IconSpec {
  size: number;
  /** Full-bleed artwork with a safe zone, for platforms that crop icons into their own shape. */
  maskable: boolean;
}

export const ICONS: Record<string, IconSpec> = {
  "icon-192.png": { size: 192, maskable: false },
  "icon-512.png": { size: 512, maskable: false },
  "maskable-512.png": { size: 512, maskable: true },
  "apple-touch-icon.png": { size: 180, maskable: true }, // iOS rounds the corners itself, so it wants a full square
};

export const ICON_BG = "#0f766e";
