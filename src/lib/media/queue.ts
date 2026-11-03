/**
 * The upload queue's rules, with no browser in them: which item goes next, how long to wait after a failure, and what happens to
 * an item at each step. The browser side (IndexedDB for the files, XHR for the upload) plugs into `UploadQueue` below, so the
 * whole behaviour (progress, retry, going offline and coming back) is tested with fakes.
 */
export type QueueStatus = "queued" | "uploading" | "failed" | "done";

export interface QueueItem {
  id: string;
  /** The workout this belongs to ("" for an answer to a coach's request). */
  sessionId: string;
  /** Set for an answer to a coach's request: the request it answers. Items without it are workout photos and videos. */
  requestId?: string | null;
  exerciseId: string | null;
  setNumber: number | null;
  kind: "photo" | "video";
  mime: string;
  bytes: number;
  durationSeconds: number | null;
  caption: string;
  status: QueueStatus;
  /** 0 to 1. */
  progress: number;
  attempts: number;
  /** Earliest time (ms) to try again. */
  nextTryAt: number;
  /** A short reason a person can read, kept when it fails. */
  error: string | null;
  createdAt: number;
}

export const MAX_ATTEMPTS = 6;
const BASE_DELAY_MS = 4_000;
const MAX_DELAY_MS = 5 * 60_000;

/** 4 s, 8 s, 16 s ... up to 5 minutes. */
export const backoffMs = (attempts: number) => Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1));

/** The next item to send: oldest first, one at a time, skipping any still waiting out a failure or out of attempts. */
export function nextToUpload(items: QueueItem[], now: number): QueueItem | null {
  if (items.some((i) => i.status === "uploading")) return null;
  return [...items].filter((i) => (i.status === "queued" || i.status === "failed") && i.attempts < MAX_ATTEMPTS && i.nextTryAt <= now).sort((a, b) => a.createdAt - b.createdAt)[0] ?? null;
}

/** When the queue should wake up next (ms), or null if there is nothing left to wait for. */
export function nextWakeAt(items: QueueItem[]): number | null {
  const waiting = items.filter((i) => (i.status === "queued" || i.status === "failed") && i.attempts < MAX_ATTEMPTS).map((i) => i.nextTryAt);
  return waiting.length ? Math.min(...waiting) : null;
}

export const start = (i: QueueItem): QueueItem => ({ ...i, status: "uploading", progress: 0, error: null });
export const progress = (i: QueueItem, fraction: number): QueueItem => ({ ...i, progress: Math.max(0, Math.min(1, fraction)) });
export const done = (i: QueueItem): QueueItem => ({ ...i, status: "done", progress: 1, error: null });
export const fail = (i: QueueItem, now: number, reason: string, retryable = true): QueueItem => {
  const attempts = i.attempts + 1;
  return { ...i, status: "failed", attempts: retryable ? attempts : MAX_ATTEMPTS, nextTryAt: now + backoffMs(attempts), error: reason, progress: 0 };
};
/** "Try again" pressed by the person: a fresh start, now. */
export const retryNow = (i: QueueItem, now: number): QueueItem => ({ ...i, status: "queued", attempts: 0, nextTryAt: now, error: null, progress: 0 });

export const isActive = (i: QueueItem) => i.status !== "done";
export const needsAttention = (i: QueueItem) => i.status === "failed" && i.attempts >= MAX_ATTEMPTS;

// --- the runner ------------------------------------------------------------------------------------------------

export interface QueueDeps {
  load(): Promise<QueueItem[]>;
  save(item: QueueItem): Promise<void>;
  remove(id: string): Promise<void>;
  /** Sends one item. Throws `UploadError` for a failure, with `retryable` false when trying again cannot help (too big, not allowed). */
  upload(item: QueueItem, onProgress: (fraction: number) => void): Promise<void>;
  isOnline(): boolean;
  now(): number;
  onChange(items: QueueItem[]): void;
}

export class UploadError extends Error {
  constructor(
    message: string,
    public readonly retryable = true,
  ) {
    super(message);
    this.name = "UploadError";
  }
}

export class UploadQueue {
  private items: QueueItem[] = [];
  private running = false;

  constructor(private readonly deps: QueueDeps) {}

  async init(): Promise<void> {
    // Anything that was mid-upload when the page closed starts again.
    this.items = (await this.deps.load()).map((i) => (i.status === "uploading" ? { ...i, status: "queued" as const, progress: 0 } : i));
    this.emit();
  }

  list = () => this.items;

  async add(item: QueueItem): Promise<void> {
    this.items = [...this.items, item];
    await this.deps.save(item);
    this.emit();
  }

  async retry(id: string): Promise<void> {
    const found = this.items.find((i) => i.id === id);
    if (!found) return;
    await this.replace(retryNow(found, this.deps.now()));
  }

  async discard(id: string): Promise<void> {
    this.items = this.items.filter((i) => i.id !== id);
    await this.deps.remove(id);
    this.emit();
  }

  /** Sends everything that is due, one at a time, until nothing is due or the connection drops. Safe to call whenever. */
  async process(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while (this.deps.isOnline()) {
        const item = nextToUpload(this.items, this.deps.now());
        if (!item) break;
        await this.replace(start(item));
        try {
          await this.deps.upload(item, (f) => {
            this.items = this.items.map((i) => (i.id === item.id ? progress(i, f) : i));
            this.emit();
          });
          const finished = done(this.items.find((i) => i.id === item.id) ?? item);
          await this.replace(finished);
          // A finished upload does not need to be remembered on the device.
          await this.deps.remove(item.id);
        } catch (e) {
          const err = e instanceof UploadError ? e : new UploadError(e instanceof Error ? e.message : "The upload failed", true);
          await this.replace(fail(this.items.find((i) => i.id === item.id) ?? item, this.deps.now(), err.message, err.retryable));
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async replace(next: QueueItem): Promise<void> {
    this.items = this.items.map((i) => (i.id === next.id ? next : i));
    if (next.status !== "done") await this.deps.save(next);
    this.emit();
  }

  private emit() {
    this.deps.onChange(this.items);
  }
}
