/**
 * The data guard's rules (PLAN-v4 section 8): while a recording is on, only the pages about the one client it is for may be
 * shown. Deny by default, so a page added later counts as "not this client" until it is listed here.
 */
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export function pageAllowedWhileRecording(url: string, clientId: string, base = "http://app.invalid"): boolean {
  if (!new RegExp(`^${UUID}$`, "i").test(clientId)) return false;
  let target: URL;
  try {
    target = new URL(url, base);
  } catch {
    return false;
  }
  if (target.origin !== new URL(base).origin) return false;
  // The client's own page, its tabs and its review studio. Not the client list, the inbox, messages or anyone else.
  return new RegExp(`^/coach/clients/${clientId}(/review)?/?$`, "i").test(target.pathname);
}

export type SharedSurface = "browser" | "window" | "monitor" | null;

/** A whole screen or another window can show things this app can't see or control. */
export const surfaceNeedsWarning = (surface: SharedSurface) => surface === "window" || surface === "monitor";
