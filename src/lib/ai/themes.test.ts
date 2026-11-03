import { describe, expect, it } from "vitest";
import { detectThemes, themesAcross } from "./themes";

describe("themes a coach sees as small tags", () => {
  it("picks up Mia's shoulder even though she never says 'pain' or 'injury'", () => {
    expect(detectThemes("Sounds good! Can we chat about it Thursday? Also my shoulder felt a bit funny on overhead press, probably just tired")).toEqual(expect.arrayContaining(["injury"]));
  });
  it.each(["my knee is grumbling a bit", "left hip feels tight after squats", "got a weird twinge in my elbow", "lower back is stiff today", "wrist has been clicking"])("%s", (t) => {
    expect(detectThemes(t)).toContain("injury");
  });
  it("does not tag ordinary talk about body parts or being back", () => {
    for (const t of ["I'm back in the gym on Monday", "took Friday off and feeling great", "squats felt strong, hips are loose", "my back squat went up 5 kg"]) expect(detectThemes(t), t).not.toContain("injury");
  });
  it("orders the tags most important first and keeps at most three", () => {
    const t = themesAcross(["Travelling for work next week", "I've been so stressed and can't sleep", "my shoulder felt funny", "really hungry lately"]);
    expect(t).toEqual(["injury", "stress", "sleep"]);
  });
  it("is empty when nothing is mentioned", () => {
    expect(themesAcross([])).toEqual([]);
    expect(themesAcross(["Thanks Jordan!"])).toEqual([]);
  });
});
