"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { beginRequestUpload, finishRequestUpload } from "@/lib/actions/requests";
import { prepareMedia } from "@/lib/media/browser";
import { idbAvailable, mediaStore } from "@/lib/media/idb";
import { UploadError, UploadQueue, isActive, type QueueItem } from "@/lib/media/queue";
import { uploadToSigned } from "@/lib/media/upload";

/**
 * The phone's upload queue for answers to a coach's requests: the same pipeline as workout photos and videos (files prepared and
 * kept on the phone, sent to private storage in the background with progress and retry, waiting when there is no signal), with
 * its own queue so the two never pick up each other's files. Use one instance per screen and pass it down.
 * `onSent` is told which request an upload finished for.
 */
export function useRequestUploads(onSent: (requestId: string) => void) {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const queue = useRef<UploadQueue | null>(null);
  const sent = useRef(onSent);
  useEffect(() => {
    sent.current = onSent;
  }, [onSent]);

  useEffect(() => {
    if (!idbAvailable()) return;
    const q = new UploadQueue({
      load: async () => (await mediaStore.list()).filter((i) => !!i.requestId),
      save: (i) => mediaStore.put(i),
      remove: (id) => mediaStore.remove(id),
      isOnline: () => navigator.onLine,
      now: () => Date.now(),
      onChange: (all) => setItems(all.filter((i) => !!i.requestId && isActive(i))),
      upload: async (item, onProgress) => {
        const requestId = item.requestId;
        if (!requestId) throw new UploadError("That file isn't part of a request.", false);
        const blobs = await mediaStore.getBlobs(item.id);
        if (!blobs) throw new UploadError("The file is no longer on this device.", false);
        const begun = await beginRequestUpload({ request_id: requestId, mime_type: item.mime, bytes: item.bytes, duration_seconds: item.durationSeconds ?? undefined });
        if (!begun.ok) throw new UploadError(begun.message, false);
        const { path, upload, thumb } = begun.data;
        let hasThumb = false;
        if (blobs.thumb && thumb) {
          try {
            await uploadToSigned({ url: thumb.url, token: thumb.token, path: thumb.path }, blobs.thumb, "image/jpeg", () => {});
            hasThumb = true;
          } catch {
            hasThumb = false; // a missing thumbnail is not worth failing the answer for
          }
        }
        await uploadToSigned({ url: upload.url, token: upload.token, path }, blobs.file, item.mime, onProgress);
        const finished = await finishRequestUpload({ submission_id: begun.data.id, has_thumb: hasThumb });
        if (!finished.ok) throw new UploadError(finished.message, true);
        sent.current(requestId);
      },
    });
    queue.current = q;
    // A first mount that is thrown away straight after (React runs effects twice in development) must not go on to upload what the
    // second one will also pick up.
    let cancelled = false;
    let timer: number | undefined;
    const kick = () => {
      void q.process();
      window.clearTimeout(timer);
      timer = window.setTimeout(kick, 15_000);
    };
    void q.init().then(() => {
      if (!cancelled) kick();
    });
    window.addEventListener("online", kick);
    return () => {
      cancelled = true;
      window.removeEventListener("online", kick);
      window.clearTimeout(timer);
      queue.current = null;
    };
  }, []);

  const add = useCallback(async (file: File, requestId: string) => {
    setProblem(null);
    const prepared = await prepareMedia(file);
    if (!prepared.ok) return setProblem(prepared.reason);
    const q = queue.current;
    if (!q) return setProblem("This browser can't save files for upload. Try a different one.");
    const id = crypto.randomUUID();
    const { media } = prepared;
    await mediaStore.putBlobs(id, media.blob, media.thumb);
    await q.add({ id, sessionId: "", requestId, exerciseId: null, setNumber: null, kind: media.kind, mime: media.mime, bytes: media.bytes, durationSeconds: media.durationSeconds, caption: "", status: "queued", progress: 0, attempts: 0, nextTryAt: 0, error: null, createdAt: Date.now() });
    void q.process();
  }, []);

  return useMemo(
    () => ({
      items,
      problem,
      add,
      forRequest: (requestId: string) => items.filter((i) => i.requestId === requestId),
      retry: (id: string) => void queue.current?.retry(id).then(() => queue.current?.process()),
      discard: (id: string) => void queue.current?.discard(id),
      clearProblem: () => setProblem(null),
    }),
    [items, problem, add],
  );
}

export type RequestUploads = ReturnType<typeof useRequestUploads>;
