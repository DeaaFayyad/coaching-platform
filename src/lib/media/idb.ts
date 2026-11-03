"use client";

import type { QueueItem } from "./queue";

/**
 * Where the queue keeps its items and the files themselves while they wait to upload: IndexedDB, on the phone, so a recording made
 * in a basement gym with no signal is still there when the person is back online (even after closing the app). Browser-only.
 */
const DB = "fitnessapp-media";
const ITEMS = "items";
const BLOBS = "blobs";

interface StoredBlobs {
  id: string;
  file: Blob;
  thumb: Blob | null;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(ITEMS, { keyPath: "id" });
      req.result.createObjectStore(BLOBS, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req ? (req.result as T) : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const idbAvailable = () => typeof indexedDB !== "undefined";

export const mediaStore = {
  async list(): Promise<QueueItem[]> {
    const db = await open();
    return ((await run<QueueItem[]>(db, ITEMS, "readonly", (s) => s.getAll())) ?? []) as QueueItem[];
  },
  async put(item: QueueItem): Promise<void> {
    const db = await open();
    await run(db, ITEMS, "readwrite", (s) => s.put(item));
  },
  async putBlobs(id: string, file: Blob, thumb: Blob | null): Promise<void> {
    const db = await open();
    await run(db, BLOBS, "readwrite", (s) => s.put({ id, file, thumb } satisfies StoredBlobs));
  },
  async getBlobs(id: string): Promise<{ file: Blob; thumb: Blob | null } | null> {
    const db = await open();
    const found = await run<StoredBlobs>(db, BLOBS, "readonly", (s) => s.get(id));
    return found ? { file: found.file, thumb: found.thumb } : null;
  },
  async remove(id: string): Promise<void> {
    const db = await open();
    await run(db, ITEMS, "readwrite", (s) => s.delete(id));
    await run(db, BLOBS, "readwrite", (s) => s.delete(id));
  },
};
