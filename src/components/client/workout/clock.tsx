"use client";

import { MonitorIcon, TimerIcon, Volume2Icon, VibrateIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { WorkoutPrefs } from "./prefs";

const pad = (n: number) => String(n).padStart(2, "0");
export const clockText = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  return h > 0 ? `${h}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
};

const nowMs = () => Date.now();

/**
 * The workout timer: always on screen, stuck under the app's header, counting from when the workout began (so it is right after
 * a refresh or a locked phone). Beside it, three switches the person can reach with a thumb: keep the screen awake, a tone and
 * a buzz when a rest is over.
 */
export function WorkoutClock({ startedAt, prefs, onPrefs, wakeLockState, onFinish, canFinish = true }: { startedAt: string; prefs: WorkoutPrefs; onPrefs: (p: WorkoutPrefs) => void; wakeLockState: "on" | "off" | "unsupported"; /** A quick way to the finish step from the top bar, which never covers a set. */ onFinish?: () => void; canFinish?: boolean }) {
  const [now, setNow] = useState(nowMs);
  useEffect(() => {
    const t = setInterval(() => setNow(nowMs()), 1000);
    return () => clearInterval(t);
  }, []);
  const elapsed = (now - new Date(startedAt).getTime()) / 1000;
  const toggle = (label: string, on: boolean, icon: React.ReactNode, onClick: () => void, disabled = false, hint?: string) => (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      disabled={disabled}
      aria-label={hint ? `${label} (${hint})` : label}
      title={hint ? `${label}: ${hint}` : label}
      className={cn("flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40", on ? "bg-brand-soft text-brand-soft-foreground" : "text-muted-foreground hover:bg-muted")}
    >
      {icon}
    </button>
  );
  return (
    <div className="sticky z-20 -mx-4 flex items-center gap-1 border-b bg-background/95 px-4 backdrop-blur" style={{ top: "calc(3.5rem + env(safe-area-inset-top))" }}>
      <TimerIcon className="size-5 text-primary" aria-hidden />
      <span role="timer" aria-label="Workout time" className="min-w-16 text-title tabular-nums">
        {clockText(elapsed)}
      </span>
      <span className="hidden flex-1 text-caption text-muted-foreground sm:inline">Workout time</span>
      <span className="flex-1 sm:hidden" />
      {toggle("Keep screen on", wakeLockState === "on" || (prefs.wakeLock && wakeLockState !== "unsupported"), <MonitorIcon className="size-5" aria-hidden />, () => onPrefs({ ...prefs, wakeLock: !prefs.wakeLock }), wakeLockState === "unsupported", wakeLockState === "unsupported" ? "not available in this browser" : undefined)}
      {toggle("Sound when rest ends", prefs.sound, <Volume2Icon className="size-5" aria-hidden />, () => onPrefs({ ...prefs, sound: !prefs.sound }))}
      {toggle("Buzz when rest ends", prefs.vibrate, <VibrateIcon className="size-5" aria-hidden />, () => onPrefs({ ...prefs, vibrate: !prefs.vibrate }))}
      {onFinish ? (
        <button type="button" onClick={onFinish} disabled={!canFinish} className="ml-1 h-9 rounded-full bg-primary px-3 text-caption font-semibold text-primary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40">
          Finish
        </button>
      ) : null}
    </div>
  );
}
