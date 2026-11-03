import { DEFAULT_PLATE_CONFIG, parsePlateConfig, type PlateConfig } from "@/lib/training/plates";

/** What a person has chosen for the workout screen, kept on the device (never sent anywhere). Reads and writes never throw. */
export interface WorkoutPrefs {
  /** A short tone when the rest is over. */
  sound: boolean;
  /** A buzz when the rest is over. */
  vibrate: boolean;
  /** Keep the screen from locking during the workout. */
  wakeLock: boolean;
}

const PREFS_KEY = "fitnessapp:workout-prefs";
const PLATES_KEY = "fitnessapp:plates";
const DEFAULT_PREFS: WorkoutPrefs = { sound: false, vibrate: true, wakeLock: false };

export function readPrefs(): WorkoutPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<WorkoutPrefs>;
    return { sound: raw.sound === true, vibrate: raw.vibrate !== false, wakeLock: raw.wakeLock === true };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function writePrefs(p: WorkoutPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // blocked storage: the choice just won't be remembered
  }
}

export function readPlateConfig(): PlateConfig {
  try {
    return parsePlateConfig(JSON.parse(localStorage.getItem(PLATES_KEY) ?? "null"));
  } catch {
    return DEFAULT_PLATE_CONFIG;
  }
}

export function writePlateConfig(c: PlateConfig) {
  try {
    localStorage.setItem(PLATES_KEY, JSON.stringify(c));
  } catch {
    // ignore
  }
}
