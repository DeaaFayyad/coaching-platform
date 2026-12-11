"use client";

import { beginVideoUpload, finishVideoUpload, publishVideo, saveVideoChapters, saveVideoDetails } from "@/lib/actions/video";
import { chaptersFromMarks } from "./chapters";
import type { LocalRecording, SendChoices } from "./local";
import { uploadInChunks } from "./upload";

/** A refusal from the server, in words for the sender. */
export class SendRefused extends Error {}

async function must<T>(promise: Promise<{ ok: true; data: T } | { ok: false; message: string }>): Promise<T> {
  const result = await promise;
  if (!result.ok) throw new SendRefused(result.message);
  return result.data;
}

/**
 * The whole journey for one recording: ask for an upload address, save what the sender chose, upload, say it's done. The
 * choices are saved first, so they hold even if processing finishes before this screen hears about it. Safe to run again
 * after a failure: it carries on with the same video.
 */
export async function sendRecording(recording: LocalRecording, file: Blob, choices: SendChoices, on: { videoId(id: string): Promise<void> | void; progress(share: number): void }, signal?: AbortSignal): Promise<{ videoId: string; status: string }> {
  const started = await must(
    beginVideoUpload({
      video_id: recording.videoId ?? undefined,
      client_id: recording.clientId,
      checkin_id: recording.checkinId ?? undefined,
      parent_id: recording.parentId ?? undefined,
      request_id: recording.requestId ?? undefined,
      media: recording.media,
      mime_type: recording.mimeType,
      bytes: file.size,
      duration_s: recording.durationS,
    }),
  );
  const video_id = started.videoId;
  await on.videoId(video_id);

  await must(saveVideoDetails({ video_id, title: choices.title, note: choices.note, trim_start_s: choices.trimStartS, trim_end_s: choices.trimEndS, publish_when_ready: choices.publish }));
  const chapters = chaptersFromMarks(recording.marks, recording.durationS);
  // Chapters are the coach's; a client's reply has none.
  if (chapters.length) await must(saveVideoChapters({ video_id, chapters }));

  await uploadInChunks({ url: started.uploadUrl, blob: file, chunkBytes: started.chunkBytes, signal, onProgress: (sent, total) => on.progress(total ? sent / total : 0) });

  let status: string = (await must(finishVideoUpload({ video_id }))).status;
  if (choices.publish) status = (await must(publishVideo({ video_id }))).status;
  return { videoId: video_id, status };
}
