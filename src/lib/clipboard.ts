/**
 * Copy text, in the places a browser allows it and a visible fallback where it doesn't. `navigator.clipboard` exists only on
 * secure pages (https, or localhost) and can be blocked by permissions; the old `execCommand` route still works on plain http.
 * Returns whether the text ended up on the clipboard so the caller can say so, instead of a button that silently does nothing.
 */
export async function copyText(text: string, env: { clipboard?: { writeText: (t: string) => Promise<void> } | null; legacy?: (t: string) => boolean } = browserEnv()): Promise<boolean> {
  try {
    if (env.clipboard) {
      await env.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the older way */
  }
  try {
    return env.legacy ? env.legacy(text) : false;
  } catch {
    return false;
  }
}

function browserEnv() {
  return {
    clipboard: typeof navigator !== "undefined" ? (navigator.clipboard ?? null) : null,
    legacy: (text: string) => {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        return document.execCommand("copy");
      } finally {
        document.body.removeChild(area);
      }
    },
  };
}
