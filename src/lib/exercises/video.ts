export interface VideoLink {
  provider: "youtube" | "vimeo" | "link";
  /** "YouTube", "Vimeo", or the site's name. */
  label: string;
  url: string;
}

/**
 * A coach's demo video is a link to YouTube, Vimeo or anywhere else on https. It opens in a new tab (the app's content policy
 * allows no embedded frames), and the label says where it goes. Anything that is not an https link gives nothing.
 */
export function parseVideoLink(input: string | null | undefined): VideoLink | null {
  if (!input) return null;
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  if (host === "youtu.be" || host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") return { provider: "youtube", label: "YouTube", url: u.toString() };
  if (host === "vimeo.com" || host === "player.vimeo.com") return { provider: "vimeo", label: "Vimeo", url: u.toString() };
  return { provider: "link", label: host, url: u.toString() };
}
