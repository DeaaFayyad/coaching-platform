"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { beginMediaUpload, finishMediaUpload } from "@/lib/actions/media";
import { idbAvailable, mediaStore } from "@/lib/media/idb";
import { prepareMedia } from "@/lib/media/browser";
import { UploadError, UploadQueue, isActive, type QueueItem } from "@/lib/media/queue";
import { uploadToSigned } from "@/lib/media/upload";

/**
 * The phone's upload queue for one workout's photos and videos. Files are prepared (photos shrunk, videos checked), kept in
 * IndexedDB, and sent to private storage in the background with progress and retry. Offline, they wait; when the connection is
 * back (or the page is opened again) they go. Returns the items still being worked on, and ways to add, retry and drop one.
 */
export function useMediaQueue(sessionId: string, onUploaded: () => void) {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const queue = useRef<UploadQueue | null>(null);
  const uploaded = useRef(onUploaded);
  useEffect(() => {
    uploaded.current = onUploaded;
  }, [onUploaded]);

  useEffect(() => {
    if (!idbAvailable()) return;
    const q = new UploadQueue({
      // Answers to a coach's request live in the same store but are sent by their own queue.
      load: async () => (await mediaStore.list()).filter((i) => !i.requestId),
      save: (i) => mediaStore.put(i),
      remove: (id) => mediaStore.remove(id),
      isOnline: () => navigator.onLine,
      now: () => Date.now(),
      onChange: (all) => setItems(all.filter((i) => i.sessionId === sessionId && isActive(i))),
      upload: async (item, onProgress) => {
        const blobs = await mediaStore.getBlobs(item.id);
        if (!blobs) throw new UploadError("The file is no longer on this device.", false);
        const begun = await beginMediaUpload({ session_id: item.sessionId, exercise_id: item.exerciseId ?? undefined, set_number: item.setNumber ?? undefined, mime_type: item.mime, bytes: item.bytes, duration_seconds: item.durationSeconds ?? undefined, caption: item.caption });
        if (!begun.ok) throw new UploadError(begun.message, false);
        const { path, upload, thumb } = begun.data;
        let hasThumb = false;
        if (blobs.thumb && thumb) {
          try {
            await uploadToSigned({ url: thumb.url, token: thumb.token, path: thumb.path }, blobs.thumb, "image/jpeg", () => {});
            hasThumb = true;
          } catch {
            hasThumb = false; // a missing thumbnail is not worth failing the upload for
          }
        }
        await uploadToSigned({ url: upload.url, token: upload.token, path }, blobs.file, item.mime, onProgress);
        const finished = await finishMediaUpload({ media_id: begun.data.id, has_thumb: hasThumb });
        if (!finished.ok) throw new UploadError(finished.message, true);
        uploaded.current();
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
      // Failed items wait out a delay: look again shortly rather than needing a tap.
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
  }, [sessionId]);

  const add = useCallback(
    async (file: File, where: { exerciseId: string | null; setNumber: number | null }) => {
      setProblem(null);
      const prepared = await prepareMedia(file);
      if (!prepared.ok) return setProblem(prepared.reason);
      const q = queue.current;
      if (!q) return setProblem("This browser can't save files for upload. Try a different one.");
      const id = crypto.randomUUID();
      const { media } = prepared;
      await mediaStore.putBlobs(id, media.blob, media.thumb);
      await q.add({ id, sessionId, exerciseId: where.exerciseId, setNumber: where.setNumber, kind: media.kind, mime: media.mime, bytes: media.bytes, durationSeconds: media.durationSeconds, caption: "", status: "queued", progress: 0, attempts: 0, nextTryAt: 0, error: null, createdAt: Date.now() });
      void q.process();
    },
    [sessionId],
  );

  return useMemo(
    () => ({
      items,
      problem,
      add,
      retry: (id: string) => void queue.current?.retry(id).then(() => queue.current?.process()),
      discard: (id: string) => void queue.current?.discard(id),
      clearProblem: () => setProblem(null),
    }),
    [items, problem, add],
  );
}
