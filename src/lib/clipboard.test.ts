import { describe, expect, it } from "vitest";
import { copyText } from "./clipboard";

describe("copyText", () => {
  it("uses the clipboard when there is one", async () => {
    let got = "";
    expect(await copyText("https://x/invite/abc", { clipboard: { writeText: async (t) => void (got = t) } })).toBe(true);
    expect(got).toBe("https://x/invite/abc");
  });
  it("falls back to the older route when the clipboard refuses or does not exist", async () => {
    let got = "";
    const legacy = (t: string) => ((got = t), true);
    expect(await copyText("a", { clipboard: { writeText: async () => Promise.reject(new Error("blocked")) }, legacy })).toBe(true);
    expect(got).toBe("a");
    got = "";
    expect(await copyText("b", { clipboard: null, legacy })).toBe(true);
    expect(got).toBe("b");
  });
  it("says so when nothing worked, so the caller can tell the person to copy it by hand", async () => {
    expect(await copyText("c", { clipboard: null })).toBe(false);
    expect(await copyText("c", { clipboard: null, legacy: () => false })).toBe(false);
    expect(await copyText("c", { clipboard: null, legacy: () => { throw new Error("no"); } })).toBe(false);
  });
});
