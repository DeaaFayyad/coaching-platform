"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const PIECES = 28;
const COLOURS = ["var(--primary)", "var(--chart-3)", "var(--chart-4)", "var(--success)", "var(--info)"];

/** A fixed spread (not random), so it looks the same every time and nothing differs between server and browser. */
const SPREAD = Array.from({ length: PIECES }, (_, i) => ({
  left: 8 + ((i * 37) % 84),
  dx: ((i * 53) % 120) - 60,
  dy: 160 + ((i * 29) % 140),
  rot: 180 + ((i * 71) % 540),
  delay: (i % 7) * 40,
  size: 6 + (i % 3) * 2,
}));

/**
 * A short burst of confetti for a milestone. It draws nothing for people who ask for reduced motion (the celebration is the
 * words and the card, not the animation), nothing on the server, and nothing a screen reader could trip over. It removes
 * itself after it finishes.
 */
const QUERY = "(prefers-reduced-motion: reduce)";
const subscribeMotion = (onChange: () => void) => {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};

export function Confetti({ onDone }: { onDone?: () => void }) {
  // On the server, and until the browser says otherwise, treat motion as unwanted: nothing is drawn.
  const reduce = useSyncExternalStore(subscribeMotion, () => window.matchMedia(QUERY).matches, () => true);
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    if (reduce) return;
    const t = window.setTimeout(() => {
      setFinished(true);
      onDone?.();
    }, 1800);
    return () => window.clearTimeout(t);
  }, [reduce, onDone]);
  if (reduce || finished) return null;
  return (
    <div aria-hidden data-confetti className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0 overflow-visible">
      {SPREAD.map((p, i) => (
        <span
          key={i}
          className="absolute top-2 block rounded-[2px] animate-confetti"
          style={{ left: `${p.left}%`, width: p.size, height: p.size * 1.6, background: COLOURS[i % COLOURS.length], animationDelay: `${p.delay}ms`, ["--dx" as string]: `${p.dx}px`, ["--dy" as string]: `${p.dy}px`, ["--rot" as string]: `${p.rot}deg` }}
        />
      ))}
    </div>
  );
}
