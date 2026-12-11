/**
 * Sends a recording to the provider in pieces (the same chunked PUT with Content-Range for Mux and the mock). A dropped
 * connection costs one piece, not the whole file: each piece is retried with a growing wait, and the provider's Range
 * header says where to carry on from.
 */
export class UploadFailed extends Error {
  constructor(
    public readonly reason: "network" | "rejected" | "cancelled",
    public readonly status?: number,
  ) {
    super(`upload_${reason}`);
    this.name = "UploadFailed";
  }
}

export interface UploadOptions {
  url: string;
  blob: Blob;
  chunkBytes: number;
  onProgress?: (sent: number, total: number) => void;
  signal?: AbortSignal;
  /** Tries per piece before giving up. */
  attempts?: number;
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
}

const RETRY = new Set([408, 425, 429, 500, 502, 503, 504]);
export const backoffMs = (attempt: number) => Math.min(30_000, 1000 * 2 ** (attempt - 1));

export async function uploadInChunks({ url, blob, chunkBytes, onProgress, signal, attempts = 6, fetch: send = fetch, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }: UploadOptions): Promise<void> {
  const total = blob.size;
  let offset = 0;
  let failures = 0;
  onProgress?.(0, total);
  while (offset < total) {
    if (signal?.aborted) throw new UploadFailed("cancelled");
    const end = Math.min(offset + chunkBytes, total);
    let response: Response | null = null;
    try {
      response = await send(url, { method: "PUT", headers: { "Content-Range": `bytes ${offset}-${end - 1}/${total}` }, body: blob.slice(offset, end), signal });
    } catch {
      if (signal?.aborted) throw new UploadFailed("cancelled");
    }
    if (response && (response.status === 200 || response.status === 201)) break;
    if (response && response.status === 308) {
      const have = /bytes=0-(\d+)/.exec(response.headers.get("range") ?? "");
      const next = have ? Number(have[1]) + 1 : end;
      failures = next > offset ? 0 : failures + 1;
      if (failures >= attempts) throw new UploadFailed("rejected", 308);
      offset = next;
      onProgress?.(offset, total);
      continue;
    }
    if (response && !RETRY.has(response.status)) throw new UploadFailed("rejected", response.status);
    failures++;
    if (failures >= attempts) throw new UploadFailed("network", response?.status);
    await wait(backoffMs(failures));
  }
  onProgress?.(total, total);
}
