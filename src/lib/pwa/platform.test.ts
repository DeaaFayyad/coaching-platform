import { describe, expect, it } from "vitest";
import { isIosDevice } from "./platform";

describe("isIosDevice", () => {
  it("recognises iPhone, iPad and iPod", () => {
    expect(isIosDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", 5)).toBe(true);
    expect(isIosDevice("Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)", 5)).toBe(true);
    expect(isIosDevice("Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0)", 5)).toBe(true);
  });
  it("recognises an iPad that presents as a Mac (touch screen), but not a real Mac", () => {
    expect(isIosDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe(true);
    expect(isIosDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe(false);
  });
  it("is false for Android and desktop browsers", () => {
    expect(isIosDevice("Mozilla/5.0 (Linux; Android 14; Pixel 7)", 5)).toBe(false);
    expect(isIosDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 0)).toBe(false);
  });
});
