"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { VIDEO_LIMITS } from "@/lib/config";
import type { DataMomentKind, Mark } from "@/lib/video/recorder/chapters";
import type { RecordingEngine } from "@/lib/video/recorder/engine";
import { bubbleAtCorner, BUBBLE_SIZES, clampBubble, type Bubble } from "@/lib/video/recorder/formats";
import { localRecordings, type LocalRecording, type SendChoices } from "@/lib/video/recorder/local";
import { SendRefused, sendRecording } from "@/lib/video/recorder/send";
import { UploadFailed } from "@/lib/video/recorder/upload";
import { RecordingBar } from "./recording-bar";
import { useRecorderGuard } from "./use-recorder-guard";

/**
 * Holds a recording above the pages, so it carries on while the coach walks through a client's pages, and holds uploads, so
 * they carry on wherever the coach goes next.
 */
export interface RecordingTarget {
  userId: string;
  side: "coach" | "client";
  clientId: string;
  clientName: string;
  checkinId: string | null;
  parentId: string | null;
  requestId: string | null;
  /** Where to come back to after stopping. */
  returnHref: string;
  maxSeconds: number;
}

export type Phase = "idle" | "recording" | "paused" | "review";

export interface Take {
  recording: LocalRecording;
  clientName: string;
  side: "coach" | "client";
  file: Blob;
}

export interface Upload {
  id: string;
  clientName: string;
  videoId: string | null;
  share: number;
  state: "sending" | "sent" | "failed";
  /** Who is sending: it changes where "View" goes and how the result is worded. */
  side: "coach" | "client";
  publish: boolean;
  status?: string;
  message?: string;
}

interface RecorderState {
  phase: Phase;
  target: RecordingTarget | null;
  seconds: number;
  marks: Mark[];
  /** Set while the coach is somewhere the recording must not see. */
  blocked: boolean;
  leavingTo: string | null;
  engineMode: string | null;
  take: Take | null;
  uploads: Upload[];
  camera: MediaStream | null;
}

interface RecorderApi extends RecorderState {
  /** The camera circle, as shares of the frame. */
  bubble: Bubble;
  setBubble(next: Bubble): void;
  getBubble(): Bubble;
  /** The camera stream while recording, for a preview in camera-only mode. */
  camera: MediaStream | null;
  start(engine: RecordingEngine, target: RecordingTarget, media: "video" | "audio", mode: string, camera: MediaStream): Promise<void>;
  stopIfRecording(): Promise<void>;
  pause(): void;
  resume(): void;
  restart(): Promise<void>;
  stop(): Promise<void>;
  mark(dataKind?: DataMomentKind, label?: string): void;
  stay(): void;
  leave(): void;
  setMarkLabel(index: number, label: string): void;
  removeMark(index: number): void;
  discardTake(): Promise<void>;
  send(take: Take, choices: SendChoices): Promise<void>;
  dismissUpload(id: string): void;
  recordingFor(id: string): Promise<{ recording: LocalRecording; file: Blob } | null>;
  keepChunk(chunk: Blob, index: number): void;
}

const Context = createContext<RecorderApi | null>(null);

export function useRecorder(): RecorderApi {
  const value = useContext(Context);
  if (!value) throw new Error("useRecorder needs a RecorderProvider");
  return value;
}

/** True while a recording is on: the shell turns off anything that could show another client. Safe outside the provider. */
export function useIsRecording(): boolean {
  const value = useContext(Context);
  return value?.phase === "recording" || value?.phase === "paused";
}

const empty: RecorderState = { phase: "idle", target: null, seconds: 0, marks: [], blocked: false, leavingTo: null, engineMode: null, take: null, uploads: [], camera: null };
const START_BUBBLE = bubbleAtCorner("bottom-left", BUBBLE_SIZES.medium, 16 / 9);

export function RecorderProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<RecorderState>(empty);
  const engine = useRef<RecordingEngine | null>(null);
  const local = useRef<LocalRecording | null>(null);
  const target = useRef<RecordingTarget | null>(null);
  const marks = useRef<Mark[]>([]);
  const blocked = useRef(false);
  const files = useRef(new Map<string, Blob>());
  const bubbleRef = useRef<Bubble>(START_BUBBLE);
  const [bubble, setBubbleState] = useState<Bubble>(START_BUBBLE);
  const setBubble = useCallback((next: Bubble) => {
    bubbleRef.current = clampBubble(next, 16 / 9);
    setBubbleState(bubbleRef.current);
  }, []);
  const getBubble = useCallback(() => bubbleRef.current, []);

  const set = useCallback((patch: Partial<RecorderState>) => setState((s) => ({ ...s, ...patch })), []);
  const active = state.phase === "recording" || state.phase === "paused";

  const newLocal = useCallback((to: RecordingTarget, media: "video" | "audio", mimeType: string): LocalRecording => {
    return { id: crypto.randomUUID(), userId: to.userId, clientId: to.clientId, checkinId: to.checkinId, parentId: to.parentId, requestId: to.requestId, media, mimeType, durationS: 0, createdAt: new Date().toISOString(), marks: [], videoId: null };
  }, []);

  /** The studio hands this to the engine, so each piece is on this device a second after it is recorded. */
  const keepChunk = useCallback((chunk: Blob, index: number) => {
    const id = local.current?.id;
    if (id) void localRecordings.addChunk(id, index, chunk).catch(() => undefined);
  }, []);

  const pause = useCallback(() => {
    if (!engine.current) return;
    engine.current.pause();
    // The exact time now: the display is refreshed every quarter second and would otherwise move on once after pausing.
    const seconds = engine.current.seconds;
    setState((s) => (s.phase === "recording" ? { ...s, phase: "paused", seconds } : s));
  }, []);

  const start = useCallback<RecorderApi["start"]>(
    async (next, to, media, mode, camera) => {
      engine.current = next;
      target.current = to;
      marks.current = [];
      local.current = newLocal(to, media, next.mimeType);
      next.start();
      local.current = { ...local.current, mimeType: next.mimeType };
      // Written as it goes. A device that won't store it still records; it just has no safety copy.
      await localRecordings.save(local.current).catch(() => undefined);
      set({ phase: "recording", target: to, seconds: 0, marks: [], blocked: false, leavingTo: null, engineMode: mode, take: null, camera });
    },
    [newLocal, set],
  );

  const resume = useCallback(() => {
    if (blocked.current || !engine.current) return;
    engine.current.resume();
    set({ phase: "recording", leavingTo: null });
  }, [set]);

  const stop = useCallback(async () => {
    const current = engine.current;
    const recording = local.current;
    const to = target.current;
    if (!current || !recording || !to) return;
    engine.current = null;
    const { blob, mimeType, durationS } = await current.stop();
    current.dispose();
    const done: LocalRecording = { ...recording, mimeType, durationS: Math.round(durationS * 10) / 10, marks: marks.current };
    local.current = done;
    await localRecordings.save(done).catch(() => undefined);
    files.current.set(done.id, blob);
    set({ phase: "review", take: { recording: done, clientName: to.clientName, side: to.side, file: blob }, leavingTo: null, blocked: false, camera: null });
    router.push(to.returnHref);
  }, [router, set]);

  const stopIfRecording = useCallback(async () => {
    if (engine.current) await stop();
  }, [stop]);

  const restart = useCallback(async () => {
    const current = engine.current;
    const recording = local.current;
    if (!current || !recording || blocked.current) return;
    await current.discard();
    await localRecordings.remove(recording.id).catch(() => undefined);
    marks.current = [];
    local.current = { ...recording, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    current.start();
    await localRecordings.save(local.current).catch(() => undefined);
    set({ phase: "recording", seconds: 0, marks: [] });
  }, [set]);

  const mark = useCallback<RecorderApi["mark"]>(
    (dataKind, label = "") => {
      if (!engine.current) return;
      marks.current = [...marks.current, { atS: engine.current.seconds, label, dataKind: dataKind ?? null }];
      set({ marks: marks.current });
      toast.message("Moment marked", { duration: 1200 });
    },
    [set],
  );

  const editMarks = useCallback((change: (list: Mark[]) => Mark[]) => {
    marks.current = change(marks.current);
    setState((s) => {
      if (!s.take) return { ...s, marks: marks.current };
      const recording = { ...s.take.recording, marks: marks.current };
      void localRecordings.save(recording).catch(() => undefined);
      return { ...s, marks: marks.current, take: { ...s.take, recording } };
    });
  }, []);

  useRecorderGuard(active ? (state.target?.clientId ?? null) : null, {
    onLeaving(url) {
      pause();
      set({ leavingTo: url });
    },
    onArrived(allowed) {
      blocked.current = !allowed;
      if (!allowed) {
        // Synchronously, before the next page is drawn; the screen catches up afterwards.
        engine.current?.pause();
        queueMicrotask(() => setState((s) => (s.phase === "recording" || s.phase === "paused" ? { ...s, phase: "paused", blocked: true } : s)));
      } else {
        queueMicrotask(() => setState((s) => (s.blocked ? { ...s, blocked: false, leavingTo: null } : s)));
      }
    },
  });

  // The clock, the length limit and the keyboard shortcut for marking a moment.
  useEffect(() => {
    if (!active) return;
    const tick = setInterval(() => {
      const seconds = engine.current?.seconds ?? 0;
      set({ seconds });
      if (target.current && seconds >= target.current.maxSeconds) void stop();
    }, 250);
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.key.toLowerCase() !== "m") return;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      e.preventDefault();
      e.stopPropagation();
      mark();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      clearInterval(tick);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [active, mark, set, stop]);

  // Pages can hide things meant only for the coach while a screen recording is on.
  useEffect(() => {
    const root = document.documentElement;
    if (active) root.dataset.recording = state.engineMode ?? "camera";
    return () => {
      delete root.dataset.recording;
    };
  }, [active, state.engineMode]);

  useEffect(() => () => engine.current?.dispose(), []);

  const sending = state.uploads.some((u) => u.state === "sending");
  useEffect(() => {
    if (!sending && state.phase !== "review") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [sending, state.phase]);

  const discardTake = useCallback(async () => {
    const recording = local.current;
    local.current = null;
    marks.current = [];
    set({ phase: "idle", take: null, target: null, marks: [] });
    if (recording) await localRecordings.remove(recording.id).catch(() => undefined);
  }, [set]);

  const send = useCallback<RecorderApi["send"]>(
    async (take, choices) => {
      let recording: LocalRecording = { ...take.recording, choices };
      const id = recording.id;
      await localRecordings.save(recording).catch(() => undefined);
      const update = (patch: Partial<Upload>) => setState((s) => ({ ...s, uploads: s.uploads.map((u) => (u.id === id ? { ...u, ...patch } : u)) }));
      setState((s) => ({
        ...s,
        ...(s.take?.recording.id === id ? { phase: "idle" as const, take: null, target: null, marks: [] } : {}),
        uploads: [...s.uploads.filter((u) => u.id !== id), { id, clientName: take.clientName, side: take.side, videoId: recording.videoId, share: 0, state: "sending", publish: choices.publish }],
      }));
      try {
        const sent = await sendRecording(recording, take.file, choices, {
          async videoId(videoId) {
            recording = { ...recording, videoId };
            update({ videoId });
            await localRecordings.save(recording).catch(() => undefined);
          },
          progress: (share) => update({ share }),
        });
        await localRecordings.remove(id).catch(() => undefined);
        files.current.delete(id);
        update({ state: "sent", share: 1, status: sent.status });
        router.refresh();
      } catch (error) {
        const message = error instanceof SendRefused ? error.message : error instanceof UploadFailed ? "The upload didn't get through." : "Something went wrong while sending.";
        update({ state: "failed", message });
      }
    },
    [router],
  );

  const stay = useCallback(() => set({ leavingTo: null }), [set]);
  const leave = useCallback(() => {
    const to = state.leavingTo;
    set({ leavingTo: null });
    if (to) router.push(to);
  }, [router, set, state.leavingTo]);
  /** The recording behind an upload: from memory, or from this device's copy after a reload. */
  const recordingFor = useCallback(async (id: string) => {
    const recording = await localRecordings.get(id).catch(() => null);
    if (!recording) return null;
    const file = files.current.get(id) ?? (await localRecordings.file(recording));
    return file.size ? { recording, file } : null;
  }, []);
  const dismissUpload = useCallback((id: string) => setState((s) => ({ ...s, uploads: s.uploads.filter((u) => u.id !== id) })), []);

  const api = useMemo<RecorderApi>(
    () => ({
      ...state,
      start,
      pause,
      resume,
      restart,
      stop,
      mark,
      stay,
      leave,
      setMarkLabel: (index, label) => editMarks((list) => list.map((m, i) => (i === index ? { ...m, label } : m))),
      removeMark: (index) => editMarks((list) => list.filter((_, i) => i !== index)),
      discardTake,
      send,
      dismissUpload,
      recordingFor,
      keepChunk,
      bubble,
      setBubble,
      getBubble,
      stopIfRecording,
    }),
    [state, start, pause, resume, restart, stop, mark, stay, leave, editMarks, discardTake, send, dismissUpload, recordingFor, keepChunk, bubble, setBubble, getBubble, stopIfRecording],
  );

  const warnAt = (state.target?.maxSeconds ?? VIDEO_LIMITS.maxCoachSeconds) - VIDEO_LIMITS.warnBeforeEndSeconds;
  return (
    <Context.Provider value={api}>
      {children}
      <RecordingBar nearLimit={active && state.seconds >= warnAt} />
    </Context.Provider>
  );
}
