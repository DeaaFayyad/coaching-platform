import type { YMD } from "@/lib/format/au";
import { ADHERENCE_CONFIG } from "./config";
import { macroSplit, type MacroSplit } from "./macro-split";
import type { Nutrients, Targets } from "./types";

type Config = { weights: { kcal: number; protein: number; carbs: number; fat: number }; minKcalForLoggedDay: number; zeroDeviation: number };

/** 1 = exactly on target, falling linearly to 0 at `zeroDeviation` (a fraction of the target) away in either direction. */
export function closeness(actual: number, target: number, zeroDeviation: number = ADHERENCE_CONFIG.zeroDeviation): number {
  if (!(target > 0)) return 0;
  return Math.max(0, 1 - Math.abs(actual - target) / target / zeroDeviation);
}

/** Protein is a floor: reaching the target is full marks, being short loses marks, exceeding it doesn't. */
export function floorScore(actual: number, target: number): number {
  if (!(target > 0)) return 0;
  return Math.min(1, Math.max(0, actual / target));
}

export interface DayAdherence {
  /** 0 to 100. */
  score: number;
  /** 0 to 100 per metric. */
  perMetric: { kcal: number; proteinG: number; carbsG: number; fatG: number };
}

/** How well one day matched its targets (DECISIONS.md D-016). */
export function dayAdherence(total: Pick<Nutrients, "kcal" | "proteinG" | "carbsG" | "fatG">, targets: Targets, config: Config = ADHERENCE_CONFIG): DayAdherence {
  const k = closeness(total.kcal, targets.kcal, config.zeroDeviation);
  const p = floorScore(total.proteinG, targets.proteinG);
  const c = closeness(total.carbsG, targets.carbsG, config.zeroDeviation);
  const f = closeness(total.fatG, targets.fatG, config.zeroDeviation);
  const w = config.weights;
  const score = (k * w.kcal + p * w.protein + c * w.carbs + f * w.fat) * 100;
  const pct = (v: number) => Math.round(v * 100);
  return { score: Math.round(score), perMetric: { kcal: pct(k), proteinG: pct(p), carbsG: pct(c), fatG: pct(f) } };
}

export interface DayInput {
  date: YMD;
  entryCount: number;
  total: Nutrients;
  targets: Targets | null;
}

export function isLoggedDay(day: Pick<DayInput, "entryCount" | "total">, config: Config = ADHERENCE_CONFIG): boolean {
  return day.entryCount >= 1 && day.total.kcal >= config.minKcalForLoggedDay;
}

export interface WeeklySummary {
  daysInPeriod: number;
  daysLogged: number;
  /** Mean intake over logged days; null if nothing was logged. */
  average: Targets | null;
  /** Mean of the targets that applied on the logged days. */
  averageTargets: Targets | null;
  /** Mean daily adherence over logged days that had targets (0-100), or null. */
  adherencePct: number | null;
  split: MacroSplit | null;
}

const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);
const round1 = (v: number) => Math.round(v * 10) / 10;

export function weeklySummary(days: DayInput[], config: Config = ADHERENCE_CONFIG): WeeklySummary {
  const logged = days.filter((d) => isLoggedDay(d, config));
  if (logged.length === 0) return { daysInPeriod: days.length, daysLogged: 0, average: null, averageTargets: null, adherencePct: null, split: null };

  const average: Targets = {
    kcal: round1(mean(logged.map((d) => d.total.kcal))),
    proteinG: round1(mean(logged.map((d) => d.total.proteinG))),
    carbsG: round1(mean(logged.map((d) => d.total.carbsG))),
    fatG: round1(mean(logged.map((d) => d.total.fatG))),
  };

  const withTargets = logged.filter((d): d is DayInput & { targets: Targets } => d.targets !== null);
  const averageTargets: Targets | null =
    withTargets.length === 0
      ? null
      : {
          kcal: round1(mean(withTargets.map((d) => d.targets.kcal))),
          proteinG: round1(mean(withTargets.map((d) => d.targets.proteinG))),
          carbsG: round1(mean(withTargets.map((d) => d.targets.carbsG))),
          fatG: round1(mean(withTargets.map((d) => d.targets.fatG))),
        };
  const adherencePct = withTargets.length === 0 ? null : Math.round(mean(withTargets.map((d) => dayAdherence(d.total, d.targets, config).score)));

  return { daysInPeriod: days.length, daysLogged: logged.length, average, averageTargets, adherencePct, split: macroSplit(average) };
}
