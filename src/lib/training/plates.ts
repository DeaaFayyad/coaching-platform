/**
 * Plate calculator: which plates to load on each side of the bar for a target weight. kg only (Australian gyms), with the
 * usual metric discs and a 20 kg bar as the defaults; both can be changed and are remembered on the device. Pure.
 */
export const DEFAULT_BAR_KG = 20;
/** Big to small: the colour-coded competition discs, then the fractional ones that let you add 0.5 kg a side. */
export const DEFAULT_PLATES_KG: readonly number[] = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5];
export const BAR_CHOICES_KG: readonly number[] = [20, 15, 10, 7, 0];

export interface PlateConfig {
  barKg: number;
  /** Plates you have, in kg. Any number of each. */
  plates: number[];
}

export const DEFAULT_PLATE_CONFIG: PlateConfig = { barKg: DEFAULT_BAR_KG, plates: [...DEFAULT_PLATES_KG] };

export interface PlatePlan {
  /** Plates for ONE side, biggest first. */
  perSide: { plate: number; count: number }[];
  /** What the bar weighs once loaded as planned. */
  loadedKg: number;
  /** The part of the target that can't be made with these plates (0 when it loads exactly). */
  shortByKg: number;
  /** The target is lighter than the empty bar. */
  belowBar: boolean;
  /** The closest weights you can load at or either side of the target, when it can't be done exactly. */
  nearest: { below: number; above: number } | null;
}

const hundredths = (kg: number) => Math.round(kg * 100);

/** Greedy from the biggest plate: with metric discs that always gives the fewest plates. Works in hundredths of a kg so 1.25 never drifts. */
export function platesFor(targetKg: number, config: PlateConfig = DEFAULT_PLATE_CONFIG): PlatePlan {
  const bar = hundredths(config.barKg);
  const target = hundredths(targetKg);
  const plates = [...new Set(config.plates.filter((p) => p > 0))].sort((a, b) => b - a);
  const empty = { perSide: [], loadedKg: config.barKg, shortByKg: 0, belowBar: false, nearest: null };
  if (!Number.isFinite(target) || target <= 0) return { ...empty, loadedKg: 0, belowBar: false };
  if (target < bar) return { ...empty, shortByKg: 0, belowBar: true };

  const load = (sideHundredths: number) => {
    let left = sideHundredths;
    const perSide: { plate: number; count: number }[] = [];
    for (const p of plates) {
      const c = hundredths(p);
      const n = Math.floor(left / c);
      if (n > 0) {
        perSide.push({ plate: p, count: n });
        left -= n * c;
      }
    }
    return { perSide, left };
  };

  const side = Math.floor((target - bar) / 2);
  const { perSide, left } = load(side);
  const loaded = bar + 2 * (side - left);
  const exact = target - loaded === 0;
  let nearest: PlatePlan["nearest"] = null;
  if (!exact) {
    // The smallest plate sets the step: the next weight up is one smallest plate more on each side.
    const step = plates.length > 0 ? hundredths(plates[plates.length - 1]) * 2 : 0;
    nearest = step > 0 ? { below: loaded / 100, above: (loaded + step) / 100 } : null;
  }
  return { perSide, loadedKg: loaded / 100, shortByKg: (target - loaded) / 100, belowBar: false, nearest };
}

/** "20 kg bar + 25 + 5 + 1.25 each side" for a screen reader and the sheet. */
export function describePlan(plan: PlatePlan, barKg: number): string {
  if (plan.belowBar) return `That is lighter than the ${barKg} kg bar.`;
  if (plan.perSide.length === 0) return barKg > 0 ? `Just the ${barKg} kg bar.` : "No plates.";
  const each = plan.perSide.map((p) => (p.count > 1 ? `${p.count} × ${p.plate}` : String(p.plate))).join(" + ");
  return `${barKg > 0 ? `${barKg} kg bar + ` : ""}${each} kg each side`;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A stored configuration back into a safe one: bad or missing values fall back to the defaults. */
export function parsePlateConfig(raw: unknown): PlateConfig {
  const r = (raw ?? {}) as { barKg?: unknown; plates?: unknown };
  const bar = num(r.barKg);
  const plates = Array.isArray(r.plates) ? r.plates.map(num).filter((p): p is number => p !== null && p > 0 && p <= 50) : [];
  return { barKg: bar !== null && bar >= 0 && bar <= 40 ? bar : DEFAULT_BAR_KG, plates: plates.length > 0 ? [...new Set(plates)].sort((a, b) => b - a).slice(0, 12) : [...DEFAULT_PLATES_KG] };
}
