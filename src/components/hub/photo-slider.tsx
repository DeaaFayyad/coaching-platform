"use client";

import { useState } from "react";
import { formatDMY } from "@/lib/format/au";

interface Side {
  takenOn: string;
  url: string | null;
}

/**
 * Two photos of the same pose, one laid over the other, with a slider between "then" and "now". The slider is a real range
 * input, so it works with a keyboard and a screen reader; the dates are printed under the picture. Photos are the client's
 * own and are only shown to them and their coach.
 */
export function PhotoSlider({ pose, then, now }: { pose: string; then: Side; now: Side }) {
  const [pos, setPos] = useState(50);
  if (!then.url || !now.url) return <p className="text-sm text-muted-foreground">Your photos couldn&apos;t be loaded just now. Try again in a moment.</p>;
  const label = pose.charAt(0).toUpperCase() + pose.slice(1);
  return (
    <figure className="grid gap-2">
      <div className="relative mx-auto aspect-[3/4] w-full max-w-xs overflow-hidden rounded-xl bg-muted">
        {/* Signed, short-lived URLs from a private bucket: next/image can't proxy these. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={now.url} alt={`${label} photo from ${formatDMY(now.takenOn)} (now)`} className="absolute inset-0 size-full object-cover" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={then.url} alt={`${label} photo from ${formatDMY(then.takenOn)} (then)`} className="absolute inset-0 size-full object-cover" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
        <div aria-hidden className="absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${pos}%` }} />
        <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">Then</span>
        <span className="absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">Now</span>
      </div>
      <div className="mx-auto w-full max-w-xs">
        <label htmlFor="then-now-slider" className="sr-only">
          Slide between your first photo and your latest
        </label>
        <input id="then-now-slider" type="range" min={0} max={100} value={pos} onChange={(e) => setPos(Number(e.target.value))} className="h-10 w-full accent-[var(--primary)]" />
      </div>
      <figcaption className="text-center text-xs text-muted-foreground">
        {label}: {formatDMY(then.takenOn)} to {formatDMY(now.takenOn)}
      </figcaption>
    </figure>
  );
}
