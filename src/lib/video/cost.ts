/**
 * A rough price for keeping one minute of video for a year, USD, on Mux basic at 1080p (D-221): a month at the full rate, two at
 * the 30-day rate, nine at the 90-day rate. Delivery falls inside Mux's free minutes at this size. An estimate for the coach's
 * usage line, not a bill.
 */
export const MUX_USD_PER_STORED_MINUTE_YEAR = 0.003 + 2 * 0.0018 + 9 * 0.0012;

/** AssemblyAI's dearer listed rate ($0.21 an audio hour), so the estimate is not too low (D-221). */
export const estimateTranscriptionUsd = (durationS: number): number => Math.round((durationS / 3600) * 0.21 * 100_000) / 100_000;

export function estimateVideoCostUsd(provider: "mux" | "mock", durationS: number): number {
  if (provider !== "mux") return 0;
  return Math.round((durationS / 60) * MUX_USD_PER_STORED_MINUTE_YEAR * 100_000) / 100_000;
}
