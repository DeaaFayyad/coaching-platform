"use client";

import { useState } from "react";
import { ImageOffIcon } from "lucide-react";
import { useRouter } from "next/navigation";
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
  const router = useRouter();
  const [pos, setPos] = useState(50);
  // Each side can fail on its own (an expired link, a dropped connection): it shows a plain placeholder and the other side still works.
  const [loaded, setLoaded] = useState({ then: false, now: false });
  const [failed, setFailed] = useState({ then: !then.url, now: !now.url });
  if (!then.url && !now.url) return <p className="text-sm text-muted-foreground">Your photos couldn&apos;t be loaded just now. Try again in a moment.</p>;
  const settle = (el: HTMLImageElement | null, side: "then" | "now") => {
    if (!el?.complete) return;
    const set = el.naturalWidth > 0 ? setLoaded : setFailed;
    set((s) => (s[side] ? s : { ...s, [side]: true }));
  };
  const label = pose.charAt(0).toUpperCase() + pose.slice(1);
  const missing = (side: "then" | "now") => (
    <div className={`absolute inset-y-0 flex flex-col items-center justify-center gap-1 bg-muted px-3 text-center text-xs text-muted-foreground ${side === "then" ? "left-0 w-1/2" : "right-0 w-1/2"}`} role="img" aria-label={`The ${side} photo couldn't be loaded`}>
      <ImageOffIcon className="size-5" aria-hidden />
      The {side} photo didn&apos;t load
    </div>
  );
  return (
    <figure className="grid gap-2">
      <div className="relative mx-auto aspect-[3/4] w-full max-w-xs overflow-hidden rounded-xl bg-muted">
        {/* Signed, short-lived URLs from a private bucket: next/image can't proxy these. */}
        {!failed.now && now.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img ref={(el) => settle(el, "now")} src={now.url} alt={`${label} photo from ${formatDMY(now.takenOn)} (now)`} onLoad={() => setLoaded((l) => ({ ...l, now: true }))} onError={() => setFailed((f) => ({ ...f, now: true }))} className={`absolute inset-0 size-full object-cover transition-opacity ${loaded.now ? "opacity-100" : "opacity-0"}`} />
        ) : null}
        {!failed.then && then.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img ref={(el) => settle(el, "then")} src={then.url} alt={`${label} photo from ${formatDMY(then.takenOn)} (then)`} onLoad={() => setLoaded((l) => ({ ...l, then: true }))} onError={() => setFailed((f) => ({ ...f, then: true }))} className={`absolute inset-0 size-full object-cover transition-opacity ${loaded.then ? "opacity-100" : "opacity-0"}`} style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
        ) : null}
        {failed.now ? missing("now") : null}
        {failed.then ? missing("then") : null}
        {(!loaded.then && !failed.then) || (!loaded.now && !failed.now) ? <div aria-hidden className="absolute inset-0 animate-pulse bg-muted" /> : null}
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
        {failed.then || failed.now ? (
          <>
            {" "}
            <button type="button" className="underline underline-offset-4" onClick={() => router.refresh()}>
              Try loading again
            </button>
          </>
        ) : null}
      </figcaption>
    </figure>
  );
}
