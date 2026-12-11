"use client";

import { CameraIcon, CircleDotIcon, Loader2Icon, MicIcon, MonitorIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { acceptVideoConsent } from "@/lib/actions/video";
import { RecordingEngine, openCameraAndMic, openScreen, stopStream, type RecordMode } from "@/lib/video/recorder/engine";
import { canCaptureScreen, captureProblem, pickMimeType } from "@/lib/video/recorder/formats";
import { surfaceNeedsWarning, type SharedSurface } from "@/lib/video/recorder/guard";
import { cn } from "@/lib/utils";
import { useRecorder, type RecordingTarget } from "./recorder-provider";

const CHECKLIST_KEY = "video-checklist-dismissed";
const subscribeNever = () => () => {};

/** The checklist shows until dismissed on this device. Read after the page loads, so the server's HTML never differs. */
const checklistListeners = new Set<() => void>();
const subscribeChecklist = (listener: () => void) => (checklistListeners.add(listener), () => void checklistListeners.delete(listener));
const checklistWanted = () => window.localStorage.getItem(CHECKLIST_KEY) !== "1";
function dismissChecklist() {
  window.localStorage.setItem(CHECKLIST_KEY, "1");
  checklistListeners.forEach((listener) => listener());
}
const screenSupported = () => canCaptureScreen({ userAgent: navigator.userAgent, hasDisplayMedia: typeof navigator.mediaDevices?.getDisplayMedia === "function", maxTouchPoints: navigator.maxTouchPoints });

const MODES: { value: RecordMode; label: string; icon: typeof CameraIcon }[] = [
  { value: "screen_camera", label: "Screen and camera", icon: CircleDotIcon },
  { value: "camera", label: "Camera only", icon: CameraIcon },
  { value: "screen", label: "Screen only", icon: MonitorIcon },
];

const select = "h-11 w-full min-w-0 rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/** How loud the microphone is, so "can they hear me?" is answered before recording. */
function MicMeter({ stream }: { stream: MediaStream }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (stream.getAudioTracks().length === 0) return;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
    void context.resume();
    const samples = new Uint8Array(analyser.fftSize);
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      const peak = samples.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0) / 128;
      if (bar.current) bar.current.style.width = `${Math.min(100, Math.round(peak * 220))}%`;
    }, 100);
    return () => {
      clearInterval(timer);
      void context.close();
    };
  }, [stream]);
  return (
    <div className="flex items-center gap-2">
      <MicIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
        <div ref={bar} className="h-full w-0 rounded-full bg-primary motion-safe:transition-[width]" />
      </div>
      <span className="sr-only">Microphone level shown as a bar. Speak to check it moves.</span>
    </div>
  );
}

export function StreamPreview({ stream, className }: { stream: MediaStream; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.srcObject = stream;
    void video.play().catch(() => undefined);
  }, [stream]);
  // Mirrored, as people expect to see themselves; the recording is not mirrored.
  return <video ref={ref} muted playsInline aria-label="Your camera" className={cn("-scale-x-100 rounded-xl bg-black object-cover", className)} />;
}

/** Camera and microphone permission, choosing devices and what to record, then the countdown. */
export function Preflight({ target, consented, onStream }: { target: RecordingTarget; consented: boolean; onStream(stream: MediaStream | null): void }) {
  const r = useRecorder();
  const hasScreen = useSyncExternalStore(subscribeNever, screenSupported, () => false);
  const [chosenMode, setMode] = useState<RecordMode | null>(null);
  const mode: RecordMode = chosenMode ?? (hasScreen ? "screen_camera" : "camera");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [cameraId, setCameraId] = useState("");
  const [microphoneId, setMicrophoneId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [agreed, setAgreed] = useState(consented);
  const checklist = useSyncExternalStore(subscribeChecklist, checklistWanted, () => false);
  const [shared, setShared] = useState<{ stream: MediaStream; surface: SharedSurface } | null>(null);
  const held = useRef<MediaStream | null>(null);
  const handedOver = useRef(false);

  const release = useCallback(() => {
    if (!handedOver.current) stopStream(held.current);
    held.current = null;
  }, []);
  useEffect(() => release, [release]);

  async function turnOn(nextMode: RecordMode = mode, camera = cameraId, microphone = microphoneId) {
    setBusy(true);
    setProblem(null);
    release();
    try {
      const opened = await openCameraAndMic(nextMode, { cameraId: camera || undefined, microphoneId: microphone || undefined });
      held.current = opened;
      setStream(opened);
      onStream(opened);
      setDevices(await navigator.mediaDevices.enumerateDevices());
    } catch (error) {
      setStream(null);
      onStream(null);
      setProblem(captureProblem((error as DOMException).name, nextMode === "screen" ? "microphone" : "camera"));
    } finally {
      setBusy(false);
    }
  }

  async function begin() {
    if (!stream) return;
    setProblem(null);
    if (typeof MediaRecorder === "undefined") return setProblem("This browser can't record. Try a current version of Chrome, Safari, Edge or Firefox.");
    if (!agreed) return;
    // The browser only opens its screen picker straight from this click, so it goes before anything that waits.
    if (mode !== "camera") {
      try {
        const screen = await openScreen();
        if (surfaceNeedsWarning(screen.surface)) return setShared(screen);
        return countIn(screen.stream);
      } catch (error) {
        return setProblem(captureProblem((error as DOMException).name, "screen"));
      }
    }
    return countIn(null);
  }

  async function countIn(screen: MediaStream | null) {
    setShared(null);
    if (!consented) void acceptVideoConsent({});
    for (const n of [3, 2, 1]) {
      setCountdown(n);
      await new Promise((done) => setTimeout(done, 1000));
    }
    setCountdown(null);
    const camera = held.current;
    if (!camera) return stopStream(screen);
    try {
      const engine = await RecordingEngine.create({ mode, camera, screen, mimeType: pickMimeType((t) => MediaRecorder.isTypeSupported(t)), bubble: r.getBubble, onChunk: r.keepChunk });
      handedOver.current = true;
      // The browser's own "Stop sharing" button ends the recording, keeping what there is.
      screen?.getVideoTracks()[0]?.addEventListener("ended", () => void r.stopIfRecording());
      await r.start(engine, target, "video", mode, camera);
    } catch {
      stopStream(screen);
      setProblem("Recording couldn't start. Reload the page and try again.");
    }
  }

  const cameras = devices.filter((d) => d.kind === "videoinput" && d.deviceId);
  const microphones = devices.filter((d) => d.kind === "audioinput" && d.deviceId);
  const firstName = target.clientName.split(/\s+/)[0];

  return (
    <div className="grid gap-4">
      {hasScreen ? (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">What to record</legend>
          <div className="flex flex-wrap gap-2">
            {MODES.map((m) => (
              <label key={m.value} className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50", mode === m.value && "border-primary bg-primary/10 font-medium")}>
                <input type="radio" name="record-mode" className="sr-only" checked={mode === m.value} onChange={() => (setMode(m.value), stream ? void turnOn(m.value) : undefined)} />
                <m.icon className="size-4" aria-hidden /> {m.label}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <div className="relative grid aspect-video place-items-center overflow-hidden rounded-xl bg-muted">
        {stream && mode !== "screen" ? <StreamPreview stream={stream} className="absolute inset-0 h-full w-full" /> : null}
        {stream && mode === "screen" ? <p className="p-4 text-center text-sm text-muted-foreground">Screen only: your microphone is on, your camera is off.</p> : null}
        {!stream ? (
          <Button type="button" onClick={() => void turnOn()} disabled={busy}>
            {busy ? <Loader2Icon className="animate-spin" aria-hidden /> : <CameraIcon aria-hidden />}
            {mode === "screen" ? "Turn on microphone" : "Turn on camera and microphone"}
          </Button>
        ) : null}
        {countdown !== null ? (
          <p role="status" aria-live="assertive" className="absolute inset-0 grid place-items-center bg-black/60 text-7xl font-bold text-white">
            {countdown}
          </p>
        ) : null}
      </div>

      {problem ? (
        <Alert variant="destructive">
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}

      {stream ? (
        <>
          <MicMeter stream={stream} />
          <div className="grid gap-3 sm:grid-cols-2">
            {mode !== "screen" && cameras.length > 1 ? (
              <div className="grid gap-1">
                <Label htmlFor="camera">Camera</Label>
                <select id="camera" className={select} value={cameraId} onChange={(e) => (setCameraId(e.target.value), void turnOn(mode, e.target.value, microphoneId))}>
                  <option value="">Default camera</option>
                  {cameras.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Camera ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {microphones.length > 1 ? (
              <div className="grid gap-1">
                <Label htmlFor="microphone">Microphone</Label>
                <select id="microphone" className={select} value={microphoneId} onChange={(e) => (setMicrophoneId(e.target.value), void turnOn(mode, cameraId, e.target.value))}>
                  <option value="">Default microphone</option>
                  {microphones.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Microphone ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      {checklist ? (
        <div className="grid gap-2 rounded-xl border p-3 text-sm">
          <p className="font-medium">Before you record</p>
          <ul className="grid list-disc gap-1 pl-5">
            <li>Only {firstName}&apos;s information should be on screen.</li>
            <li>Close other clients&apos; documents, tabs and chats.</li>
            <li>Turn off notifications on this computer or phone.</li>
          </ul>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={dismissChecklist}
          >
            Got it, don&apos;t show again
          </Button>
        </div>
      ) : null}

      {!consented ? (
        <div className="flex items-start gap-3 rounded-xl border p-3 text-sm">
          <Checkbox id="video-consent" checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} className="mt-0.5" />
          <label htmlFor="video-consent">I understand these videos can contain health information. They are stored by our video provider outside Australia, visible only to me and the client they&apos;re for, and I&apos;ll only publish what that client should see.</label>
        </div>
      ) : null}

      <Button type="button" size="lg" onClick={() => void begin()} disabled={!stream || !agreed || countdown !== null}>
        <CircleDotIcon aria-hidden /> Start recording
      </Button>

      <Dialog open={shared !== null} onOpenChange={(open) => (open ? undefined : (stopStream(shared?.stream), setShared(null)))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>You&apos;re sharing {shared?.surface === "monitor" ? "your whole screen" : "a window"}</DialogTitle>
            <DialogDescription>
              Everything on it will be in the video, and this app can&apos;t check it for you. Close other clients&apos; information and turn off notifications first, or share just this tab instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => (stopStream(shared?.stream), setShared(null))}>
              Choose again
            </Button>
            <Button type="button" onClick={() => shared && void countIn(shared.stream)}>
              It&apos;s clear, start
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
