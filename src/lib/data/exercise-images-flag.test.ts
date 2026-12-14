import { afterEach, describe, expect, it, vi } from "vitest";
import { exerciseImagesEnabled } from "@/lib/env";
import { fakeDb } from "@/test/fake-db";
import { loadExerciseDetail } from "./exercise-detail";

const BENCH = { id: "bench", name: "Barbell Bench Press", muscle_group: "chest", equipment: "barbell", equipment_detail: null, exercise_type: "weight_reps", level: null, category: null, force: null, mechanic: null, primary_muscles: ["chest"], secondary_muscles: [], steps: ["Lower the bar."], images: ["bench/0.jpg", "bench/1.jpg"], source: "free-exercise-db", license: "Unlicense", instructions: "", video_url: null };

const load = async () => {
  const { db } = fakeDb({ exercises: [BENCH] });
  const storage = { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://files.test/${path}` } }) }) };
  return loadExerciseDetail(Object.assign(db as object, { storage }) as never, { exerciseId: "bench", profileId: "p", clientId: null, isCoach: false });
};

afterEach(() => vi.unstubAllEnvs());

describe("the exercise pictures switch", () => {
  it("is on in development and off in production when unset", () => {
    vi.stubEnv("EXERCISE_IMAGES_ENABLED", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(exerciseImagesEnabled()).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(exerciseImagesEnabled()).toBe(false);
  });

  it("is off in the public demo when unset, even on a development build", () => {
    vi.stubEnv("EXERCISE_IMAGES_ENABLED", "");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEMO_MODE", "1");
    expect(exerciseImagesEnabled()).toBe(false);
  });

  it("does what it is told, either way", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EXERCISE_IMAGES_ENABLED", "1");
    expect(exerciseImagesEnabled()).toBe(true);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("EXERCISE_IMAGES_ENABLED", "0");
    expect(exerciseImagesEnabled()).toBe(false);
  });

  it("off, the server gives no picture addresses and keeps the words", async () => {
    vi.stubEnv("EXERCISE_IMAGES_ENABLED", "0");
    const off = await load();
    expect(off?.images).toEqual([]);
    expect(off?.steps).toEqual(["Lower the bar."]);
    vi.stubEnv("EXERCISE_IMAGES_ENABLED", "1");
    expect((await load())?.images).toEqual(["https://files.test/bench/0.jpg", "https://files.test/bench/1.jpg"]);
  });
});
