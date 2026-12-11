"use client";

import { CaptionsIcon, CaptionsOffIcon, Loader2Icon, MaximizeIcon, MicIcon, PauseIcon, PictureInPicture2Icon, PlayIcon, RotateCcwIcon, RotateCwIcon, Volume2Icon, VolumeXIcon } from "lucide-react";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { getVideoPlayback } from "@/lib/actions/video";
import { clipWindow, resumeAt, totalWatched, WatchTracker } from "@/lib/video/progress";
import { parseStoryboard, tileAt, type Tile } from "@/lib/video/storyboard";
import type { Playback } from "@/lib/video/types";
import { buildVtt, clockTime, parseVtt } from "@/lib/video/vtt";
import { cn } from "@/lib/utils";

export interface PlayerHandle {
  seek(seconds: number, play?: boolean): void;
  time(): number;
}

export interface PlayerProps {
  videoId: string;
  label: string;
  media: "video" | "audio";
  /** From the provider; used when the file itself doesn't say. */
  durationS: number;
  captions: { vtt: string; language: string } | null;
  chapters: { startS: number; title: string }[];
  /** Times that have comments. */
  commentTimes: number[];
  /** Where this viewer got to, and how much they had watched. */
  start: { positionS: number; watchedS: number };
  /** Clients get no download or "save as" from the player. */
  allowDownload: boolean;
  onTime(seconds: number): void;
  onProgress?(positionS: number, watchedS: number): void;
  ref?: React.Ref<PlayerHandle>;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const CAPTIONS_KEY = "video-captions";
const SPEED_KEY = "video-speed";
const CAPTION_LABEL = "Captions";

/** A remembered setting, read after the page loads so the server's HTML never differs from the browser's. */
function useSetting(key: string, fallback: string): [string, (value: string) => void] {
  const value = useSyncExternalStore(
    (listener) => {
      window.addEventListener(`setting:${key}`, listener);
      return () => window.removeEventListener(`setting:${key}`, listener);
    },
    () => window.localStorage.getItem(key) ?? fallback,
    () => fallback,
  );
  const set = useCallback(
    (next: string) => {
      window.localStorage.setItem(key, next);
      window.dispatchEvent(new Event(`setting:${key}`));
    },
    [key],
  );
  return [value, set];
}

type SafariVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/**
 * The player: signed, short-lived sources asked for on each visit; our own captions (so a coach's corrections show); keyboard
 * and screen-reader friendly controls; timeline pictures; and a note of how far the viewer got.
 */
export function VideoPlayer({ videoId, label, media, durationS, captions, chapters, commentTimes, start, allowDownload, onTime, onProgress, ref }: PlayerProps) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(durationS);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [resumed, setResumed] = useState(0);
  const [hover, setHover] = useState<{ at: number; x: number } | null>(null);
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [captionsSetting, setCaptions] = useSetting(CAPTIONS_KEY, "off");
  const [speedSetting, setSpeed] = useSetting(SPEED_KEY, "1");
  const captionsOn = captionsSetting === "on";
  const speed = SPEEDS.includes(Number(speedSetting)) ? Number(speedSetting) : 1;
  const canPip = useSyncExternalStore(
    () => () => {},
    () => media === "video" && document.pictureInPictureEnabled === true,
    () => false,
  );

  const window_ = playback ? clipWindow(playback.src) : { from: 0, to: null };
  const from = window_.from;
  const tracker = useRef(new WatchTracker());
  const resumeFrom = useRef<number | null>(null);
  const retried = useRef(false);
  const latest = useRef({ time: 0, length: durationS, onProgress, before: start.watchedS });
  useEffect(() => {
    latest.current = { ...latest.current, time, length, onProgress };
  });

  const load = useCallback(async () => {
    const result = await getVideoPlayback({ video_id: videoId }).catch(() => null);
    if (result?.ok) {
      setPlayback(result.data);
      setFailed(null);
    } else setFailed(result?.message ?? "The video couldn't be loaded. Check your connection and try again.");
  }, [videoId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a signed address is fetched on arrival; state is set after the await
    void load();
  }, [load]);

  // Attach the source. Safari (and recent Chrome) play streams themselves; elsewhere hls.js does it, loaded only then.
  useEffect(() => {
    const el = video.current;
    if (!el || !playback) return;
    let hls: { destroy(): void } | null = null;
    let cancelled = false;
    if (playback.type === "hls" && !el.canPlayType("application/vnd.apple.mpegurl")) {
      void import("hls.js/light").then(({ default: Hls }) => {
        if (cancelled) return;
        if (!Hls.isSupported()) {
          el.src = playback.src;
          return;
        }
        const player = new Hls();
        player.loadSource(playback.src);
        player.attachMedia(el);
        hls = player;
      });
    } else el.src = playback.src;
    return () => {
      cancelled = true;
      hls?.destroy();
    };
  }, [playback]);

  useEffect(() => {
    if (!playback?.storyboardUrl) return;
    let stop = false;
    void fetch(playback.storyboardUrl)
      .then((r) => (r.ok ? r.text() : ""))
      .then((vtt) => (stop ? undefined : setTiles(parseStoryboard(vtt))))
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [playback?.storyboardUrl]);

  // Our captions, from the saved transcript, shifted if the file starts before the video does.
  useEffect(() => {
    const el = video.current;
    if (!el || !captions?.vtt) return;
    const shifted = buildVtt(parseVtt(captions.vtt).map((c) => ({ ...c, start: c.start + from, end: c.end + from })));
    const url = URL.createObjectURL(new Blob([shifted], { type: "text/vtt" }));
    const track = document.createElement("track");
    track.kind = "captions";
    track.label = CAPTION_LABEL;
    track.srclang = captions.language.slice(0, 2);
    track.src = url;
    el.appendChild(track);
    return () => {
      track.remove();
      URL.revokeObjectURL(url);
    };
  }, [captions?.vtt, captions?.language, from]);

  // Only our captions are ever shown (a stream can carry the provider's own as well).
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const apply = () => {
      for (const track of Array.from(el.textTracks)) track.mode = track.label === CAPTION_LABEL && captionsOn ? "showing" : "disabled";
    };
    apply();
    el.textTracks.addEventListener("addtrack", apply);
    el.addEventListener("loadeddata", apply);
    return () => {
      el.textTracks.removeEventListener("addtrack", apply);
      el.removeEventListener("loadeddata", apply);
    };
  }, [captionsOn, captions?.vtt, playback]);

  useEffect(() => {
    if (video.current) video.current.playbackRate = speed;
  }, [speed, playback]);

  /** Saves where the viewer is: now and then, on pause and when they leave. */
  const report = useCallback(() => {
    const now = latest.current;
    if (!now.onProgress || tracker.current.seconds < 0.5) return;
    now.onProgress(now.time, totalWatched(now.before, tracker.current.seconds, now.length || now.time));
  }, []);
  useEffect(() => {
    const timer = setInterval(() => (video.current && !video.current.paused ? report() : undefined), 10_000);
    const onHide = () => (document.visibilityState === "hidden" ? report() : undefined);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onHide);
      report();
    };
  }, [report]);

  const total = window_.to !== null ? window_.to - from : length;
  const seek = useCallback(
    (seconds: number, play = false) => {
      const el = video.current;
      if (!el) return;
      const target = Math.min(Math.max(0, seconds), Math.max(0, (latest.current.length || seconds) - 0.1));
      tracker.current.jump();
      el.currentTime = from + target;
      setTime(target);
      onTime(target);
      setResumed(0);
      if (play) void el.play().catch(() => undefined);
    },
    [from, onTime],
  );
  useImperativeHandle(ref, () => ({ seek, time: () => latest.current.time }), [seek]);

  const toggle = useCallback(() => {
    const el = video.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  }, []);
  const toggleMute = useCallback(() => {
    const el = video.current;
    if (el) el.muted = !el.muted;
  }, []);
  const fullscreen = useCallback(() => {
    const el = box.current;
    const media_ = video.current as SafariVideo | null;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (el?.requestFullscreen) void el.requestFullscreen();
    else media_?.webkitEnterFullscreen?.(); // iPhone only lets the video itself fill the screen
  }, []);
  const pip = useCallback(() => {
    if (document.pictureInPictureElement) void document.exitPictureInPicture();
    else void video.current?.requestPictureInPicture().catch(() => undefined);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName ?? "")) return;
      // Space and Enter already press a focused button or link.
      if ((e.key === " " || e.key === "Enter") && t?.closest("button, a, [role=tab]")) return;
      if (t?.closest("[role=tablist], [role=dialog]")) return;
      const now = latest.current.time;
      const actions: Record<string, () => void> = {
        " ": toggle,
        k: toggle,
        j: () => seek(now - 10),
        l: () => seek(now + 10),
        ArrowLeft: () => seek(now - 5),
        ArrowRight: () => seek(now + 5),
        ArrowUp: () => video.current && (video.current.volume = Math.min(1, video.current.volume + 0.1)),
        ArrowDown: () => video.current && (video.current.volume = Math.max(0, video.current.volume - 0.1)),
        f: fullscreen,
        c: () => setCaptions(captionsOn ? "off" : "on"),
        m: toggleMute,
      };
      const action = actions[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      // The arrows only steer the video while it has the focus; elsewhere they scroll the page.
      if (!action || (e.key.startsWith("Arrow") && !box.current?.contains(t))) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, seek, fullscreen, toggleMute, setCaptions, captionsOn]);

  function onLoadedMetadata(el: HTMLVideoElement) {
    if (!Number.isFinite(el.duration)) {
      // A file straight from a browser's recorder doesn't say how long it is until it is read to the end.
      el.addEventListener("durationchange", () => Number.isFinite(el.duration) && (el.currentTime = from + (resumeFrom.current ?? 0)), { once: true });
      el.currentTime = 1e7;
    } else setLength((window_.to ?? el.duration) - from);
    const known = Number.isFinite(el.duration) ? (window_.to ?? el.duration) - from : durationS;
    const at = resumeFrom.current ?? resumeAt(start.positionS, known);
    if (resumeFrom.current === null && at > 0) setResumed(at);
    resumeFrom.current = at;
    if (Number.isFinite(el.duration)) el.currentTime = from + at;
    el.playbackRate = speed;
    setTime(at);
  }

  function onTimeUpdate(el: HTMLVideoElement) {
    if (el.seeking && el.currentTime > 1e6) return;
    const at = Math.max(0, el.currentTime - from);
    if (window_.to !== null && el.currentTime >= window_.to) el.pause();
    if (!el.paused) tracker.current.tick(at);
    setTime(at);
    onTime(at);
  }

  /** A link that has run out (an hour old) is replaced once, carrying on from the same place. */
  function onError() {
    if (!playback) return;
    if (!retried.current) {
      retried.current = true;
      resumeFrom.current = latest.current.time;
      void load();
    } else setFailed("This video won't play in this browser. Try again, or use a current version of Safari or Chrome.");
  }

  const at = (seconds: number) => `${total > 0 ? Math.min(100, (seconds / total) * 100) : 0}%`;
  const preview = hover ? tileAt(tiles, hover.at) : null;

  return (
    <div ref={box} role="region" aria-label={`Video player: ${label}`} tabIndex={0} className="group grid gap-2 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&:fullscreen]:content-center [&:fullscreen]:bg-black [&:fullscreen]:p-3 [&:fullscreen]:text-white">
      <div className={cn("relative overflow-hidden rounded-xl bg-black", media === "audio" ? "h-28" : "aspect-video")}>
        <video
          ref={video}
          playsInline
          preload="metadata"
          poster={media === "video" ? (playback?.posterUrl ?? undefined) : undefined}
          controlsList={allowDownload ? undefined : "nodownload"}
          onContextMenu={allowDownload ? undefined : (e) => e.preventDefault()}
          onClick={toggle}
          onPlay={() => setPlaying(true)}
          onPause={() => (setPlaying(false), tracker.current.jump(), report())}
          onEnded={() => report()}
          onWaiting={() => setWaiting(true)}
          onPlaying={() => setWaiting(false)}
          onCanPlay={() => setWaiting(false)}
          onSeeking={() => tracker.current.jump()}
          onLoadedMetadata={(e) => onLoadedMetadata(e.currentTarget)}
          onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setLength((window_.to ?? e.currentTarget.duration) - from)}
          onTimeUpdate={(e) => onTimeUpdate(e.currentTarget)}
          onVolumeChange={(e) => (setVolume(e.currentTarget.volume), setMuted(e.currentTarget.muted))}
          onError={onError}
          className="h-full w-full object-contain"
        />
        {media === "audio" ? (
          <p className="pointer-events-none absolute inset-0 grid place-items-center text-white/80">
            <span className="flex items-center gap-2 text-sm">
              <MicIcon className="size-5" aria-hidden /> Voice note
            </span>
          </p>
        ) : null}
        {!playback || waiting ? (
          failed ? null : (
            <p role="status" className="pointer-events-none absolute inset-0 grid place-items-center text-white">
              <Loader2Icon className="size-8 animate-spin" aria-hidden />
              <span className="sr-only">Loading the video</span>
            </p>
          )
        ) : null}
        {failed ? (
          <div role="alert" className="absolute inset-0 grid content-center justify-items-center gap-2 bg-black/80 p-4 text-center text-sm text-white">
            <p>{failed}</p>
            <Button type="button" size="sm" variant="secondary" onClick={() => ((retried.current = false), void load())}>
              Try again
            </Button>
          </div>
        ) : null}
      </div>

      {resumed > 0 ? (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Carrying on from {clockTime(resumed)}.
          <button type="button" className="font-medium underline underline-offset-4" onClick={() => seek(0)}>
            Start over
          </button>
        </p>
      ) : null}

      <div
        className="relative h-8"
        onPointerMove={(e) => {
          const bounds = e.currentTarget.getBoundingClientRect();
          const share = Math.min(1, Math.max(0, (e.clientX - bounds.left) / bounds.width));
          setHover({ at: share * total, x: share });
        }}
        onPointerLeave={() => setHover(null)}
      >
        <input
          type="range"
          min={0}
          max={total || 0}
          step={0.1}
          value={Math.min(time, total || 0)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Seek"
          aria-valuetext={`${clockTime(time)} of ${clockTime(total)}`}
          className="absolute inset-x-0 top-1 h-6 w-full cursor-pointer accent-[var(--primary)]"
        />
        {chapters.map((c) => (
          <span key={`${c.startS}-${c.title}`} aria-hidden title={c.title} className="pointer-events-none absolute top-0 h-2 w-0.5 -translate-x-1/2 rounded bg-foreground/60" style={{ left: at(c.startS) }} />
        ))}
        {commentTimes.map((t, i) => (
          <span key={`${t}-${i}`} aria-hidden className="pointer-events-none absolute bottom-0 size-1.5 -translate-x-1/2 rounded-full bg-primary" style={{ left: at(t) }} />
        ))}
        {hover && total > 0 ? (
          <div aria-hidden className="pointer-events-none absolute bottom-full z-10 mb-1 grid -translate-x-1/2 justify-items-center gap-1" style={{ left: `${Math.min(88, Math.max(12, hover.x * 100))}%` }}>
            {preview ? (
              <span className="rounded-md border bg-black" style={{ width: preview.width / 2, height: preview.height / 2, backgroundImage: `url(${JSON.stringify(preview.url)})`, backgroundPosition: `-${preview.x / 2}px -${preview.y / 2}px`, backgroundSize: `${(Math.max(...tiles.map((t) => t.x)) + preview.width) / 2}px auto` }} />
            ) : playback?.type === "file" && media === "video" ? (
              <FramePreview src={playback.src} seconds={from + hover.at} />
            ) : null}
            <span className="rounded bg-black px-1.5 py-0.5 text-xs tabular-nums text-white">{clockTime(hover.at)}</span>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" variant="ghost" size="icon" aria-label={playing ? "Pause" : "Play"} aria-keyshortcuts="k" onClick={toggle}>
          {playing ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />}
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label="Back 10 seconds" aria-keyshortcuts="j" onClick={() => seek(time - 10)}>
          <RotateCcwIcon aria-hidden />
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label="Forward 10 seconds" aria-keyshortcuts="l" onClick={() => seek(time + 10)}>
          <RotateCwIcon aria-hidden />
        </Button>
        <span className="px-1 text-sm tabular-nums">
          {clockTime(time)} / {clockTime(total)}
        </span>
        <span className="ml-auto flex items-center gap-1">
          <Button type="button" variant="ghost" size="icon" aria-label={muted || volume === 0 ? "Unmute" : "Mute"} aria-keyshortcuts="m" onClick={toggleMute}>
            {muted || volume === 0 ? <VolumeXIcon aria-hidden /> : <Volume2Icon aria-hidden />}
          </Button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            aria-label="Volume"
            onChange={(e) => {
              if (!video.current) return;
              video.current.volume = Number(e.target.value);
              video.current.muted = false;
            }}
            className="hidden w-20 accent-[var(--primary)] sm:block"
          />
          <select aria-label="Playback speed" value={speed} onChange={(e) => setSpeed(e.target.value)} className="h-9 rounded-lg border border-input bg-background px-1 text-sm text-foreground">
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
          {captions?.vtt ? (
            <Button type="button" variant={captionsOn ? "secondary" : "ghost"} size="icon" aria-label="Captions" aria-pressed={captionsOn} aria-keyshortcuts="c" onClick={() => setCaptions(captionsOn ? "off" : "on")}>
              {captionsOn ? <CaptionsIcon aria-hidden /> : <CaptionsOffIcon aria-hidden />}
            </Button>
          ) : null}
          {canPip ? (
            <Button type="button" variant="ghost" size="icon" aria-label="Picture in picture" onClick={pip}>
              <PictureInPicture2Icon aria-hidden />
            </Button>
          ) : null}
          <Button type="button" variant="ghost" size="icon" aria-label="Full screen" aria-keyshortcuts="f" onClick={fullscreen}>
            <MaximizeIcon aria-hidden />
          </Button>
        </span>
      </div>
    </div>
  );
}

/** A still from the file itself, for providers with no timeline pictures. */
function FramePreview({ src, seconds }: { src: string; seconds: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && Number.isFinite(seconds)) ref.current.currentTime = seconds;
  }, [seconds]);
  return <video ref={ref} src={src.split("#")[0]} muted playsInline preload="metadata" className="h-20 w-36 rounded-md border bg-black object-contain" />;
}
