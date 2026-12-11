/** Choosing what to record in, and what this device can do. Pure, so it is tested without a browser. */

// MP4 first: Safari cannot play WebM, and it is what Safari records.
const VIDEO_TYPES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
const AUDIO_TYPES = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];

/** The best type this browser says it can record, or null (let the browser pick its own). */
export function pickMimeType(isSupported: (type: string) => boolean, media: "video" | "audio" = "video"): string | null {
  return (media === "audio" ? AUDIO_TYPES : VIDEO_TYPES).find((type) => isSupported(type)) ?? null;
}

export interface DeviceFacts {
  userAgent: string;
  hasDisplayMedia: boolean;
  /** iPadOS says it is a Mac; touch points give it away. */
  maxTouchPoints: number;
}

/** Screen capture works in desktop browsers only. Where it doesn't, the choice is simply not offered. */
export function canCaptureScreen({ userAgent, hasDisplayMedia, maxTouchPoints }: DeviceFacts): boolean {
  if (!hasDisplayMedia) return false;
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(userAgent)) return false;
  return !(/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

export type CaptureDevice = "camera" | "microphone" | "screen";

/** What to tell someone when the browser says no. */
export function captureProblem(errorName: string, device: CaptureDevice): string {
  const what = device === "camera" ? "camera and microphone" : device;
  if (errorName === "NotAllowedError" || errorName === "SecurityError") {
    return device === "screen"
      ? "Screen sharing didn't start. Choose a screen or tab when your browser asks, or switch to camera only."
      : `Your browser is blocking the ${what}. Allow it from the icon in the address bar (or in your phone's settings for this site), then try again.`;
  }
  if (errorName === "NotFoundError" || errorName === "OverconstrainedError") return `No ${device} was found. Plug one in or pick another, then try again.`;
  if (errorName === "NotReadableError" || errorName === "AbortError") return `The ${what} wouldn't start. Another app may be using it; close it and try again.`;
  return `The ${what} couldn't start. Reload the page and try again.`;
}

export type CornerPosition = "top-left" | "top-right" | "bottom-left" | "bottom-right";
export interface Bubble {
  /** Centre, as a share of the frame (0 to 1). */
  x: number;
  y: number;
  /** Diameter, as a share of the frame's height. */
  size: number;
}
export const BUBBLE_SIZES = { small: 0.18, medium: 0.26, large: 0.36 } as const;
export type BubbleSize = keyof typeof BUBBLE_SIZES;

/** Where the camera circle sits when a corner is picked, leaving a margin. */
export function bubbleAtCorner(corner: CornerPosition, size: number, aspect: number): Bubble {
  const marginY = 0.03;
  const marginX = marginY / aspect;
  const rx = size / 2 / aspect;
  const ry = size / 2;
  return {
    x: corner.endsWith("left") ? marginX + rx : 1 - marginX - rx,
    y: corner.startsWith("top") ? marginY + ry : 1 - marginY - ry,
    size,
  };
}

/** Keeps the whole circle inside the frame while it is dragged. */
export function clampBubble(bubble: Bubble, aspect: number): Bubble {
  const rx = bubble.size / 2 / aspect;
  const ry = bubble.size / 2;
  const within = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  return { x: within(bubble.x, rx, 1 - rx), y: within(bubble.y, ry, 1 - ry), size: bubble.size };
}

/** Recording time, not counting pauses. */
export class Stopwatch {
  private banked = 0;
  private since: number | null = null;
  constructor(private readonly now: () => number = () => performance.now()) {}
  start() {
    this.since ??= this.now();
  }
  pause() {
    if (this.since !== null) this.banked += this.now() - this.since;
    this.since = null;
  }
  reset() {
    this.banked = 0;
    this.since = null;
  }
  get seconds(): number {
    return (this.banked + (this.since === null ? 0 : this.now() - this.since)) / 1000;
  }
}
