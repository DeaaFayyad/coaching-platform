/**
 * WebVTT, as much of it as captions and storyboards need. Pure and safe in the browser: the player, the transcript panel and
 * the server all read and write cues through this.
 */
export interface Cue {
  start: number;
  end: number;
  text: string;
}

const TIME = /^(?:(\d+):)?([0-5]?\d):([0-5]\d)(?:[.,](\d{1,3}))?$/;

export function parseTime(value: string): number | null {
  const m = TIME.exec(value.trim());
  if (!m) return null;
  const [, h = "0", min, s, ms = "0"] = m;
  return Number(h) * 3600 + Number(min) * 60 + Number(s) + Number(ms.padEnd(3, "0")) / 1000;
}

export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 1000));
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(Math.floor(total / 3_600_000))}:${pad(Math.floor((total % 3_600_000) / 60_000))}:${pad(Math.floor((total % 60_000) / 1000))}.${pad(total % 1000, 3)}`;
}

/** The cues of a WebVTT (or SRT) file. Headers, notes, cue numbers, settings and markup tags are dropped. */
export function parseVtt(vtt: string): Cue[] {
  const cues: Cue[] = [];
  for (const block of vtt.replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at === -1) continue;
    const [from, to] = lines[at].split("-->");
    const start = parseTime(from);
    const end = parseTime((to ?? "").trim().split(/\s+/)[0] ?? "");
    if (start === null || end === null || end < start) continue;
    const text = lines.slice(at + 1).join(" ").replace(/<[^>]*>/g, "").trim();
    if (text) cues.push({ start, end, text });
  }
  return cues.sort((a, b) => a.start - b.start);
}

/** A cue's words can't contain the arrow or a blank line, which would change what the file says. */
const clean = (text: string) => text.replace(/-->/g, "→").replace(/\s*\n\s*/g, " ").replace(/[<>]/g, "").trim();

export function buildVtt(cues: Cue[]): string {
  const body = cues.filter((c) => clean(c.text)).map((c) => `${formatTime(c.start)} --> ${formatTime(c.end)}\n${clean(c.text)}`);
  return ["WEBVTT", ...body].join("\n\n") + "\n";
}

/** The plain transcript of some cues. */
export const cuesToText = (cues: Cue[]): string => cues.map((c) => clean(c.text)).filter(Boolean).join("\n");

/** The cue showing at a moment, or -1. */
export function cueAt(cues: Cue[], t: number): number {
  for (let i = cues.length - 1; i >= 0; i--) if (t >= cues[i].start) return t < cues[i].end ? i : -1;
  return -1;
}

/** A running time for people to read: 0:07, 12:03, 1:02:09. */
export function clockTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
