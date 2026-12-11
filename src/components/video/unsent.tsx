"use client";

import { DownloadIcon, Trash2Icon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format/au";
import { downloadRecording, localRecordings, type LocalRecording } from "@/lib/video/recorder/local";
import { clockTime } from "@/lib/video/vtt";
import { useRecorder, type RecordingTarget } from "./recorder-provider";

/** Recordings that are still only on this device: a closed tab or a failed upload loses nothing. */
export function UnsentRecordings({ target, timeZone }: { target: RecordingTarget; timeZone: string }) {
  const r = useRecorder();
  const [found, setFound] = useState<LocalRecording[]>([]);
  const busy = [...r.uploads.map((u) => u.id), r.take?.recording.id];

  const load = useCallback(async () => {
    const all = await localRecordings.list(target.userId).catch(() => []);
    setFound(all.filter((x) => x.clientId === target.clientId));
  }, [target.userId, target.clientId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading this device's storage, which only exists in the browser
    if (r.phase === "idle") void load();
  }, [load, r.phase, r.uploads.length]);

  const waiting = found.filter((x) => !busy.includes(x.id));
  if (r.phase !== "idle" || waiting.length === 0) return null;

  async function use(recording: LocalRecording, then: "send" | "download" | "delete") {
    if (then === "delete") {
      await localRecordings.remove(recording.id);
      return load();
    }
    const got = await r.recordingFor(recording.id);
    if (!got) return void toast.error("Nothing was saved for that recording.");
    if (then === "download") return downloadRecording(got.file, recording.createdAt);
    // One cut off by a closed tab has no length yet: about a second for each saved piece.
    const durationS = got.recording.durationS || (await localRecordings.pieces(recording.id));
    await r.send({ recording: { ...got.recording, durationS }, file: got.file, clientName: target.clientName, side: target.side }, got.recording.choices ?? { publish: false, title: "", note: "", trimStartS: null, trimEndS: null });
  }

  return (
    <section aria-label="Not uploaded yet" className="grid gap-2 rounded-xl border p-3">
      <h2 className="text-sm font-semibold">Still only on this device</h2>
      <ul className="grid gap-2">
        {waiting.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="mr-auto">
              {formatDateTime(x.createdAt, timeZone)}
              {x.durationS ? ` · ${clockTime(x.durationS)}` : " · interrupted"}
            </span>
            <Button type="button" size="sm" onClick={() => void use(x, "send")}>
              {x.choices?.publish ? "Retry upload" : "Upload as draft"}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => void use(x, "download")}>
              <DownloadIcon aria-hidden /> Download
            </Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-label="Delete this recording from this device" onClick={() => void use(x, "delete")}>
              <Trash2Icon aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
