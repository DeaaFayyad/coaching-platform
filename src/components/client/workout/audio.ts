/**
 * The end-of-rest tone. A browser only lets a page make sound after the person has touched it, so `primeAudio` is called when a
 * set is ticked (a touch), and `beep` can then sound later when the rest ends. Browser-only; every call is safe to ignore.
 */
let ctx: AudioContext | null = null;

export function primeAudio() {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    // no audio: fine
  }
}

export function beep() {
  try {
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const [i, freq] of [880, 1175].entries()) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t + i * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.2, t + i * 0.22 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.22 + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.22);
      osc.stop(t + i * 0.22 + 0.2);
    }
  } catch {
    // ignore
  }
}
