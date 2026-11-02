import type { CardLine } from "./lines";

/** Feed (4:5) and story (9:16) sizes, in pixels. */
export const SIZES = { feed: { width: 1080, height: 1350, label: "Feed, 1080 × 1350" }, story: { width: 1080, height: 1920, label: "Story, 1080 × 1920" } } as const;
export type SizeKey = keyof typeof SIZES;

export interface DrawInput {
  size: SizeKey;
  /** The coach's brand colour (#rrggbb). Used for the accents; text stays white on dark for contrast. */
  colour: string;
  coachName: string;
  logo: CanvasImageSource | null;
  title: string;
  subtitle: string;
  lines: CardLine[];
  caption: string;
  photos: { then: CanvasImageSource; now: CanvasImageSource; thenLabel: string; nowLabel: string } | null;
}

const FONT = '-apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/** Draws a cover-fitted image into a box. */
function cover(ctx: CanvasRenderingContext2D, img: CanvasImageSource, x: number, y: number, w: number, h: number) {
  const iw = (img as HTMLImageElement).naturalWidth || (img as HTMLCanvasElement).width;
  const ih = (img as HTMLImageElement).naturalHeight || (img as HTMLCanvasElement).height;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 24);
  ctx.clip();
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
  ctx.restore();
}

/**
 * Draws a recap card. White text on a dark background (so it reads well whatever colour the coach chose), the coach's colour
 * as accent bars, their logo and name at the top, the client's chosen figures in the middle, and the caption at the bottom.
 */
export function drawRecap(canvas: HTMLCanvasElement, d: DrawInput): void {
  const { width: W, height: H } = SIZES[d.size];
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  const pad = 80;
  const inner = W - pad * 2;

  ctx.fillStyle = "#0e1014";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = d.colour;
  ctx.fillRect(0, 0, W, 18);

  // Header: logo and coach name, and what this is.
  let y = 96;
  if (d.logo) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pad, y, 96, 96, 20);
    ctx.clip();
    ctx.drawImage(d.logo, pad, y, 96, 96);
    ctx.restore();
  }
  ctx.fillStyle = "#ffffff";
  ctx.font = `600 38px ${FONT}`;
  ctx.textBaseline = "middle";
  ctx.fillText(d.coachName, pad + (d.logo ? 120 : 0), y + 48);
  y += 96 + 64;

  ctx.textBaseline = "alphabetic";
  ctx.font = `800 80px ${FONT}`;
  for (const l of wrap(ctx, d.title, inner)) {
    ctx.fillText(l, pad, y);
    y += 88;
  }
  ctx.fillStyle = "#b7bdc9";
  ctx.font = `400 32px ${FONT}`;
  ctx.fillText(d.subtitle, pad, y);
  y += 48;
  ctx.fillStyle = d.colour;
  ctx.fillRect(pad, y, 120, 8);
  y += 56;

  // Optional before and after.
  const captionLines = (() => {
    ctx.font = `400 38px ${FONT}`;
    return wrap(ctx, d.caption, inner);
  })();
  const captionHeight = captionLines.length * 52 + 48;
  if (d.photos) {
    const gap = 24;
    const pw = (inner - gap) / 2;
    const ph = d.size === "story" ? 560 : 420;
    cover(ctx, d.photos.then, pad, y, pw, ph);
    cover(ctx, d.photos.now, pad + pw + gap, y, pw, ph);
    ctx.fillStyle = "#ffffff";
    ctx.font = `600 28px ${FONT}`;
    ctx.fillText(d.photos.thenLabel, pad, y + ph + 40);
    ctx.fillText(d.photos.nowLabel, pad + pw + gap, y + ph + 40);
    y += ph + 40 + 48;
  }

  // The figures, as many as fit above the caption.
  const bottom = H - 80 - captionHeight;
  const room = bottom - y;
  const per = d.photos ? 150 : 190;
  const fit = Math.max(1, Math.min(d.lines.length, Math.floor(room / per)));
  for (const line of d.lines.slice(0, fit)) {
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${d.photos ? 76 : 92}px ${FONT}`;
    ctx.fillText(line.value, pad, y + (d.photos ? 66 : 80));
    ctx.fillStyle = "#e5e8ef";
    ctx.font = `500 34px ${FONT}`;
    ctx.fillText(line.label, pad, y + (d.photos ? 108 : 128));
    if (line.note && !d.photos) {
      ctx.fillStyle = "#9aa1b0";
      ctx.font = `400 28px ${FONT}`;
      ctx.fillText(line.note, pad, y + 164);
    }
    y += per;
  }

  // Caption, at the bottom.
  const top = H - 80 - captionHeight + 24;
  ctx.fillStyle = d.colour;
  ctx.fillRect(pad, top - 36, 6, captionLines.length * 52 + 16);
  ctx.fillStyle = "#ffffff";
  ctx.font = `400 38px ${FONT}`;
  captionLines.forEach((l, i) => ctx.fillText(l, pad + 28, top + 8 + i * 52));
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no image"))), "image/png"));
}

/** Loads an image for drawing. `anonymous` so a cross-origin image (a coach's logo, a signed photo link) can be drawn without tainting the canvas. */
export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image failed"));
    img.src = url;
  });
}
