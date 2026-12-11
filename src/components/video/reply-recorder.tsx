"use client";

import { CameraIcon, CircleDotIcon, DownloadIcon, Loader2Icon, MicIcon, SendIcon, SquareIcon, Trash2Icon, VideoIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { plural } from "@/lib/format/plural";
import { RecordingEngine, openCameraAndMic, stopStream } from "@/lib/video/recorder/engine";
import { captureProblem, pickMimeType } from "@/lib/video/recorder/formats";
import { downloadRecording, localRecordings, type LocalRecording } from "@/lib/video/recorder/local";
import { SendRefused, sendRecording } from "@/lib/video/recorder/send";
import { UploadFailed } from "@/lib/video/recorder/upload";
import { clockTime } from "@/lib/video/vtt";
import { StreamPreview } from "./preflight";

type Media = "video" | "audio";

interface Take {
  recording: LocalRecording;
  file: Blob;
  url: string;
}

export interface ReplyRecorderProps {
  maxSeconds: number;
  /** Offer a voice note as well as video. */
  voice: boolean;
  /** Send as a reply to a review. Without this, the finished file is handed back through `onFile`. */
  reply?: { userId: string; clientId: string; parentId: string; coachName: string };
  onFile?: (file: File) => void | Promise<void>;
  /** The button that sends or uses the recording. */
  sendLabel: string;
}

type Step = "idle" | "starting" | "ready" | "recording" | "review" | "sending" | "sent";

const SEND = { publish: true, title: "", note: "", trimStartS: null, trimEndS: null };

/**
 * A short camera or voice recording on a phone or laptop: record, watch it back, then send. For a reply, each second is kept
 * on the device until the provider has the whole file, so a lost connection loses nothing.
 */
export function ReplyRecorder({ maxSeconds, voice, reply, onFile, sendLabel }: ReplyRecorderProps) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("idle");
  const [media, setMedia] = useState<Media>("video");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [take, setTake] = useState<Take | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [share, setShare] = useState(0);
  const [kept, setKept] = useState<LocalRecording[]>([]);
  const engine = useRef<RecordingEngine | null>(null);
  const current = useRef<LocalRecording | null>(null);
  const held = useRef<MediaStream | null>(null);

  const release = useCallback(() => {
    engine.current?.dispose();
    engine.current = null;
    stopStream(held.current);
    held.current = null;
    setStream(null);
  }, []);
  useEffect(
    () => () => {
      engine.current?.dispose();
      stopStream(held.current);
    },
    [],
  );

  const userId = reply?.userId;
  const parentId = reply?.parentId;
  const findKept = useCallback(async () => {
    if (!userId) return;
    const all = await localRecordings.list(userId).catch(() => []);
    setKept(all.filter((x) => x.parentId === parentId && x.id !== current.current?.id));
  }, [userId, parentId]);
  useEffect(() => {
    void findKept();
  }, [findKept]);

  useEffect(() => {
    if (step !== "recording" && step !== "sending" && step !== "review") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [step]);

  const show = (recording: LocalRecording, file: Blob) => setTake({ recording, file, url: URL.createObjectURL(file) });
  const preview = take?.url;
  useEffect(() => (preview ? () => URL.revokeObjectURL(preview) : undefined), [preview]);

  async function turnOn(kind: Media) {
    setMedia(kind);
    setProblem(null);
    if (typeof MediaRecorder === "undefined") return setProblem("This browser can't record. Try a current version of Safari or Chrome.");
    setStep("starting");
    release();
    try {
      const opened = await openCameraAndMic(kind === "audio" ? "voice" : "camera", {});
      held.current = opened;
      setStream(opened);
      setStep("ready");
    } catch (error) {
      setProblem(captureProblem((error as DOMException).name, kind === "audio" ? "microphone" : "camera"));
      setStep("idle");
    }
  }

  async function record() {
    const camera = held.current;
    if (!camera) return;
    try {
      const next = await RecordingEngine.create({
        mode: media === "audio" ? "voice" : "camera",
        camera,
        screen: null,
        mimeType: pickMimeType((t) => MediaRecorder.isTypeSupported(t), media),
        bubble: () => ({ x: 0, y: 0, size: 0 }),
        onChunk: (chunk, index) => {
          if (reply && current.current) void localRecordings.addChunk(current.current.id, index, chunk).catch(() => undefined);
        },
      });
      engine.current = next;
      next.start();
      current.current = { id: crypto.randomUUID(), userId: reply?.userId ?? "", clientId: reply?.clientId ?? "", checkinId: null, parentId: reply?.parentId ?? null, requestId: null, media, mimeType: next.mimeType, durationS: 0, createdAt: new Date().toISOString(), marks: [], videoId: null, choices: SEND };
      if (reply) await localRecordings.save(current.current).catch(() => undefined);
      setSeconds(0);
      setStep("recording");
    } catch {
      setProblem("Recording couldn't start. Reload the page and try again.");
    }
  }

  const stop = useCallback(async () => {
    const running = engine.current;
    const recording = current.current;
    if (!running || !recording) return;
    engine.current = null;
    const { blob, mimeType, durationS } = await running.stop();
    running.dispose();
    held.current = null;
    setStream(null);
    const done = { ...recording, mimeType, durationS: Math.round(durationS * 10) / 10 };
    current.current = done;
    if (done.userId) await localRecordings.save(done).catch(() => undefined);
    setTake({ recording: done, file: blob, url: URL.createObjectURL(blob) });
    setStep("review");
  }, []);

  useEffect(() => {
    if (step !== "recording") return;
    const tick = setInterval(() => {
      const now = engine.current?.seconds ?? 0;
      setSeconds(now);
      if (now >= maxSeconds) void stop();
    }, 250);
    return () => clearInterval(tick);
  }, [step, maxSeconds, stop]);

  async function discard(recording: LocalRecording | undefined) {
    if (recording?.userId) await localRecordings.remove(recording.id).catch(() => undefined);
    if (recording && recording.id === current.current?.id) {
      current.current = null;
      setTake(null);
      setProblem(null);
      setStep("idle");
    }
    await findKept();
  }

  async function send() {
    if (!take) return;
    if (!reply) {
      const type = take.recording.mimeType.split(";")[0];
      await onFile?.(new File([take.file], `recording.${type.endsWith("mp4") ? "mp4" : "webm"}`, { type }));
      current.current = null;
      setTake(null);
      return setStep("idle");
    }
    setStep("sending");
    setProblem(null);
    setShare(0);
    let recording = take.recording;
    try {
      await sendRecording(recording, take.file, recording.choices ?? SEND, {
        async videoId(videoId) {
          recording = { ...recording, videoId };
          setTake((t) => (t ? { ...t, recording } : t));
          await localRecordings.save(recording).catch(() => undefined);
        },
        progress: setShare,
      });
      await localRecordings.remove(recording.id).catch(() => undefined);
      current.current = null;
      setTake(null);
      setStep("sent");
      router.refresh();
    } catch (error) {
      setProblem(error instanceof SendRefused ? error.message : error instanceof UploadFailed ? "The upload didn't get through. Your recording is still here." : "Something went wrong while sending. Your recording is still here.");
      setStep("review");
    }
  }

  async function reopen(recording: LocalRecording) {
    const file = await localRecordings.file(recording);
    if (!file.size) return discard(recording);
    // One cut off by a closed tab has no length yet: about a second for each saved piece.
    const durationS = recording.durationS || (await localRecordings.pieces(recording.id));
    const found = { ...recording, durationS };
    current.current = found;
    setMedia(found.media);
    show(found, file);
    setStep("review");
    setKept((all) => all.filter((x) => x.id !== recording.id));
  }

  const length = plural(Math.round(maxSeconds / 60), "minute");

  return (
    <div className="grid gap-3">
      {problem ? (
        <Alert variant="destructive">
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}

      {step === "idle" || step === "starting" || step === "sent" ? (
        <>
          {step === "sent" ? (
            <p role="status" className="text-sm font-medium">
              Sent{reply ? ` to ${reply.coachName}` : ""}.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="h-11" disabled={step === "starting"} onClick={() => void turnOn("video")}>
              {step === "starting" && media === "video" ? <Loader2Icon className="animate-spin" aria-hidden /> : <VideoIcon aria-hidden />} Record video
            </Button>
            {voice ? (
              <Button type="button" variant="outline" className="h-11" disabled={step === "starting"} onClick={() => void turnOn("audio")}>
                {step === "starting" && media === "audio" ? <Loader2Icon className="animate-spin" aria-hidden /> : <MicIcon aria-hidden />} Record voice note
              </Button>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">Up to {length}. You can watch it back before it goes anywhere.</p>
        </>
      ) : null}

      {step === "ready" || step === "recording" ? (
        <>
          {media === "video" && stream ? <StreamPreview stream={stream} className="aspect-video w-full" /> : null}
          {media === "audio" ? (
            <p className="flex items-center gap-2 rounded-xl border p-3 text-sm">
              <MicIcon className="size-4" aria-hidden /> {step === "recording" ? "Listening…" : "Microphone is on."}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            {step === "ready" ? (
              <>
                <Button type="button" className="h-11" onClick={() => void record()}>
                  <CircleDotIcon aria-hidden /> Start recording
                </Button>
                <Button type="button" variant="ghost" className="h-11" onClick={() => (release(), setStep("idle"))}>
                  <CameraIcon aria-hidden /> Cancel
                </Button>
              </>
            ) : (
              <>
                <Button type="button" className="h-11" onClick={() => void stop()}>
                  <SquareIcon aria-hidden /> Stop
                </Button>
                <span role="timer" aria-label="Recorded time" className="text-lg font-semibold tabular-nums">
                  {clockTime(seconds)}
                  <span className="text-sm font-normal text-muted-foreground"> / {clockTime(maxSeconds)}</span>
                </span>
              </>
            )}
          </div>
        </>
      ) : null}

      {(step === "review" || step === "sending") && take ? (
        <>
          {take.recording.media === "video" ? (
            <video src={take.url} controls playsInline aria-label="Preview of your recording" className="aspect-video w-full rounded-xl bg-black" />
          ) : (
            <audio src={take.url} controls aria-label="Preview of your voice note" className="w-full" />
          )}
          {step === "sending" ? (
            <p role="status" className="flex items-center gap-2 text-sm">
              <Loader2Icon className="size-4 animate-spin" aria-hidden /> Sending… {Math.round(share * 100)}%
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="h-11" onClick={() => void send()}>
                <SendIcon aria-hidden /> {problem ? "Try again" : sendLabel}
              </Button>
              <Button type="button" variant="outline" className="h-11" onClick={() => void discard(take.recording).then(() => turnOn(media))}>
                Record again
              </Button>
              <Button type="button" variant="ghost" className="h-11" onClick={() => downloadRecording(take.file, take.recording.createdAt)}>
                <DownloadIcon aria-hidden /> Save a copy
              </Button>
              <Button type="button" variant="ghost" className="h-11" onClick={() => void discard(take.recording)}>
                <Trash2Icon aria-hidden /> Discard
              </Button>
            </div>
          )}
        </>
      ) : null}

      {step === "idle" && kept.length > 0 ? (
        <section aria-label="Not sent yet" className="grid gap-2 rounded-xl border p-3">
          <h3 className="text-sm font-semibold">Still on this device, not sent</h3>
          <ul className="grid gap-2">
            {kept.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="mr-auto">{x.media === "audio" ? "Voice note" : "Video"}{x.durationS ? ` · ${clockTime(x.durationS)}` : ""}</span>
                <Button type="button" size="sm" onClick={() => void reopen(x)}>
                  Open it
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => void discard(x)}>
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
