/**
 * A coach's logo. The file is re-encoded in the browser (so it is a plain PNG, WebP or JPEG with no metadata), uploaded to the
 * public `branding` bucket inside a folder named after the coach, and its path is saved on the coach. These helpers are the
 * single definition of what a valid logo path is, used by the uploader, the server action and the tests (D-112).
 */
export const LOGO_BUCKET = "branding";
export const LOGO_MAX_EDGE = 512;
/** A little under the bucket's 512 KiB limit. */
export const LOGO_MAX_BYTES = 480_000;

export const LOGO_TYPES = { "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg" } as const;
export type LogoMime = keyof typeof LOGO_TYPES;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `<coach id>/logo-<token>.<ext>`: a new name each time, so a replaced logo is never served from a stale cache. */
export function logoObjectPath(coachId: string, mime: LogoMime, token: string): string {
  return `${coachId}/logo-${token}.${LOGO_TYPES[mime]}`;
}

/** Whether `path` is a logo that belongs to this coach, in the shape the uploader produces and nothing else. */
export function isLogoPathFor(coachId: string, path: string): boolean {
  if (!UUID.test(coachId)) return false;
  const m = /^([0-9a-f-]{36})\/logo-([0-9a-f]{8,36})\.(png|webp|jpg)$/i.exec(path);
  return m !== null && m[1].toLowerCase() === coachId.toLowerCase();
}

/** The address a browser or an email client loads a logo from, or null when there is none (or the project URL isn't known). */
export function logoPublicUrl(supabaseUrl: string | undefined, path: string | null | undefined): string | null {
  if (!path || !supabaseUrl) return null;
  try {
    const origin = new URL(supabaseUrl).origin;
    return `${origin}/storage/v1/object/public/${LOGO_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
  } catch {
    return null;
  }
}
