"use client";

import type { Mark } from "./chapters";

/**
 * The copy of a recording kept on this device until the provider has all of it, so ten minutes of talking is never lost to a
 * dropped connection or a closed tab. Pieces are written as they are recorded. Removed as soon as the upload is confirmed.
 */
export interface LocalRecording {
  id: string;
  /** The signed-in person, so a shared computer never offers one account's recording to another. */
  userId: string;
  clientId: string;
  checkinId: string | null;
  parentId: string | null;
  requestId: string | null;
  media: "video" | "audio";
  mimeType: string;
  durationS: number;
  createdAt: string;
  marks: Mark[];
  /** Set once the server has made the video, so a retry goes to the same one. */
  videoId: string | null;
  /** What the sender chose, kept so a retry (even after closing the tab) does the same thing. */
  choices?: SendChoices;
}

export interface SendChoices {
  publish: boolean;
  title: string;
  note: string;
  trimStartS: number | null;
  trimEndS: number | null;
}

const DB = "fitnessapp-recordings";
const RECORDINGS = "recordings";
const CHUNKS = "chunks";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(RECORDINGS, { keyPath: "id" });
      request.result.createObjectStore(CHUNKS, { keyPath: ["recordingId", "index"] });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(store: string, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const request = work(tx.objectStore(store));
      tx.oncomplete = () => resolve(request ? (request.result as T) : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

const rangeFor = (recordingId: string) => IDBKeyRange.bound([recordingId, 0], [recordingId, Number.MAX_SAFE_INTEGER]);

export const localRecordings = {
  async save(recording: LocalRecording): Promise<void> {
    await run(RECORDINGS, "readwrite", (s) => s.put(recording));
  },
  async get(recordingId: string): Promise<LocalRecording | null> {
    return (await run<LocalRecording>(RECORDINGS, "readonly", (s) => s.get(recordingId))) ?? null;
  },
  async addChunk(recordingId: string, index: number, data: Blob): Promise<void> {
    await run(CHUNKS, "readwrite", (s) => s.put({ recordingId, index, data }));
  },
  async file(recording: Pick<LocalRecording, "id" | "mimeType">): Promise<Blob> {
    const chunks = (await run<{ data: Blob }[]>(CHUNKS, "readonly", (s) => s.getAll(rangeFor(recording.id)))) ?? [];
    return new Blob(
      chunks.map((c) => c.data),
      { type: recording.mimeType },
    );
  },
  /** How many one-second pieces were saved. */
  async pieces(recordingId: string): Promise<number> {
    return (await run<number>(CHUNKS, "readonly", (s) => s.count(rangeFor(recordingId)))) ?? 0;
  },
  async list(userId: string): Promise<LocalRecording[]> {
    const all = (await run<LocalRecording[]>(RECORDINGS, "readonly", (s) => s.getAll())) ?? [];
    return all.filter((r) => r.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async clearChunks(recordingId: string): Promise<void> {
    await run(CHUNKS, "readwrite", (s) => s.delete(rangeFor(recordingId)));
  },
  async remove(recordingId: string): Promise<void> {
    await run(CHUNKS, "readwrite", (s) => s.delete(rangeFor(recordingId)));
    await run(RECORDINGS, "readwrite", (s) => s.delete(recordingId));
  },
};

export function downloadRecording(blob: Blob, createdAt: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `recording-${createdAt.slice(0, 10)}.${blob.type.includes("mp4") ? "mp4" : "webm"}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
