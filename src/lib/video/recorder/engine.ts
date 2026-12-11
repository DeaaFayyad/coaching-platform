"use client";

import type { Bubble } from "./formats";
import { Stopwatch } from "./formats";
import type { SharedSurface } from "./guard";

/**
 * The browser half of recording: takes the camera, microphone and screen streams, draws the camera circle over the screen on
 * a canvas when both are wanted, mixes the two sounds, and records one file. It knows nothing about React or the server.
 */
/** "voice" is a voice note: the microphone and no picture. */
export type RecordMode = "screen_camera" | "camera" | "screen" | "voice";

export interface CameraChoice {
  cameraId?: string;
  microphoneId?: string;
}

export function openCameraAndMic(mode: RecordMode, { cameraId, microphoneId }: CameraChoice): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(microphoneId ? { deviceId: { exact: microphoneId } } : {}) },
    video: mode === "screen" || mode === "voice" ? false : { width: { ideal: 1280 }, height: { ideal: 720 }, ...(cameraId ? { deviceId: { exact: cameraId } } : { facingMode: "user" }) },
  });
}

/** Must be called straight from a click. Offers this tab first, and doesn't let the shared tab be swapped mid-recording. */
export async function openScreen(): Promise<{ stream: MediaStream; surface: SharedSurface }> {
  const options = {
    video: { frameRate: { ideal: 30 }, width: { max: 1920 }, height: { max: 1080 } },
    audio: true,
    preferCurrentTab: true,
    selfBrowserSurface: "include",
    surfaceSwitching: "exclude",
    systemAudio: "include",
  };
  const stream = await navigator.mediaDevices.getDisplayMedia(options as DisplayMediaStreamOptions);
  const surface = (stream.getVideoTracks()[0]?.getSettings() as { displaySurface?: SharedSurface } | undefined)?.displaySurface ?? null;
  return { stream, surface };
}

export const stopStream = (stream: MediaStream | null | undefined) => stream?.getTracks().forEach((t) => t.stop());

export interface EngineOptions {
  mode: RecordMode;
  camera: MediaStream;
  screen: MediaStream | null;
  mimeType: string | null;
  /** Read on every frame, so dragging the circle shows in the recording at once. */
  bubble: () => Bubble;
  onChunk?: (chunk: Blob, index: number) => void;
}

const FPS = 30;

async function videoFor(stream: MediaStream): Promise<HTMLVideoElement> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();
  return video;
}

export class RecordingEngine {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private clock = new Stopwatch();
  private worker: Worker | null = null;
  private audio: AudioContext | null = null;
  private output: MediaStream | null = null;
  private canvasStream: MediaStream | null = null;

  private constructor(private readonly options: EngineOptions) {}

  static async create(options: EngineOptions): Promise<RecordingEngine> {
    const engine = new RecordingEngine(options);
    await engine.build();
    return engine;
  }

  private async build() {
    const { mode, camera, screen } = this.options;
    const sound = this.mixSound(camera, screen);
    if (mode === "voice") {
      if (!sound) throw new DOMException("no microphone", "NotFoundError");
      this.output = new MediaStream([sound]);
      return;
    }
    let picture: MediaStreamTrack | undefined;
    if (mode === "camera") picture = camera.getVideoTracks()[0];
    else if (mode === "screen") picture = screen?.getVideoTracks()[0];
    else picture = (await this.composite(camera, screen!)).getVideoTracks()[0];
    if (!picture) throw new DOMException("no picture", "NotFoundError");
    this.output = new MediaStream([picture, ...(sound ? [sound] : [])]);
  }

  /** The microphone alone goes straight through; with screen or tab sound as well, the two are mixed. */
  private mixSound(camera: MediaStream, screen: MediaStream | null): MediaStreamTrack | undefined {
    const mic = camera.getAudioTracks()[0];
    const shared = screen?.getAudioTracks()[0];
    if (!shared) return mic;
    this.audio = new AudioContext();
    const out = this.audio.createMediaStreamDestination();
    for (const track of [mic, shared]) if (track) this.audio.createMediaStreamSource(new MediaStream([track])).connect(out);
    void this.audio.resume();
    return out.stream.getAudioTracks()[0];
  }

  private async composite(camera: MediaStream, screen: MediaStream): Promise<MediaStream> {
    const [shot, face] = await Promise.all([videoFor(screen), videoFor(camera)]);
    const canvas = document.createElement("canvas");
    canvas.width = shot.videoWidth || 1280;
    canvas.height = shot.videoHeight || 720;
    const ctx = canvas.getContext("2d", { alpha: false })!;
    const draw = () => {
      // The shared screen can change size (a window being resized); follow it.
      if (shot.videoWidth && (canvas.width !== shot.videoWidth || canvas.height !== shot.videoHeight)) {
        canvas.width = shot.videoWidth;
        canvas.height = shot.videoHeight;
      }
      ctx.drawImage(shot, 0, 0, canvas.width, canvas.height);
      const bubble = this.options.bubble();
      const diameter = bubble.size * canvas.height;
      const x = bubble.x * canvas.width;
      const y = bubble.y * canvas.height;
      const side = Math.min(face.videoWidth, face.videoHeight);
      if (!side) return;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, diameter / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(face, (face.videoWidth - side) / 2, (face.videoHeight - side) / 2, side, side, x - diameter / 2, y - diameter / 2, diameter, diameter);
      ctx.restore();
    };
    draw();
    this.worker = new Worker("/recorder-clock.js");
    this.worker.onmessage = draw;
    this.worker.postMessage(1000 / FPS);
    this.canvasStream = canvas.captureStream(FPS);
    return this.canvasStream;
  }

  start() {
    const { mimeType, mode, onChunk } = this.options;
    this.chunks = [];
    this.clock.reset();
    this.recorder = new MediaRecorder(this.output!, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: mode === "camera" ? 1_500_000 : 2_500_000, audioBitsPerSecond: 96_000 });
    this.recorder.ondataavailable = (event) => {
      if (event.data.size === 0) return;
      this.chunks.push(event.data);
      onChunk?.(event.data, this.chunks.length - 1);
    };
    this.recorder.start(1000);
    this.clock.start();
  }

  /** Takes effect before the next frame: the data guard calls this just before another page draws. */
  pause() {
    if (this.recorder?.state === "recording") this.recorder.pause();
    this.clock.pause();
  }

  resume() {
    if (this.recorder?.state === "paused") this.recorder.resume();
    this.clock.start();
  }

  get seconds() {
    return this.clock.seconds;
  }

  get mimeType() {
    return this.recorder?.mimeType || this.options.mimeType || "video/webm";
  }

  private end(): Promise<void> {
    const recorder = this.recorder;
    this.clock.pause();
    if (!recorder || recorder.state === "inactive") return Promise.resolve();
    return new Promise((done) => {
      recorder.onstop = () => done();
      recorder.stop();
    });
  }

  async stop(): Promise<{ blob: Blob; mimeType: string; durationS: number }> {
    const durationS = this.seconds;
    await this.end();
    return { blob: new Blob(this.chunks, { type: this.mimeType }), mimeType: this.mimeType, durationS };
  }

  /** Throws away what was recorded; the streams stay open for another go. */
  async discard() {
    if (this.recorder) this.recorder.ondataavailable = null;
    await this.end();
    this.chunks = [];
    this.clock.reset();
  }

  /** Lets go of the camera, microphone and screen. */
  dispose() {
    this.worker?.terminate();
    this.worker = null;
    void this.audio?.close();
    stopStream(this.canvasStream);
    stopStream(this.options.camera);
    stopStream(this.options.screen);
  }
}
