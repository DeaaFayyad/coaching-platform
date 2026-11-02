import { describe, expect, it } from "vitest";
import { isLogoPathFor, logoObjectPath, logoPublicUrl } from "./logo";

const COACH = "11111111-2222-4333-8444-555555555555";
const OTHER = "99999999-2222-4333-8444-555555555555";

describe("logo paths", () => {
  it("builds a path the checker accepts, inside the coach's own folder", () => {
    const p = logoObjectPath(COACH, "image/png", "abcdef0123456789");
    expect(p).toBe(`${COACH}/logo-abcdef0123456789.png`);
    expect(isLogoPathFor(COACH, p)).toBe(true);
    expect(isLogoPathFor(COACH, logoObjectPath(COACH, "image/jpeg", "abcdef0123456789"))).toBe(true);
    expect(isLogoPathFor(COACH, logoObjectPath(COACH, "image/webp", "abcdef0123456789"))).toBe(true);
  });

  it("refuses another coach's folder, other file types and anything that isn't the exact shape", () => {
    const ok = `${COACH}/logo-abcdef0123456789.png`;
    expect(isLogoPathFor(OTHER, ok)).toBe(false);
    for (const bad of [
      `${COACH}/logo-abcdef0123456789.svg`,
      `${COACH}/logo-abcdef0123456789.gif`,
      `${COACH}/logo-abcdef0123456789.png/extra`,
      `${COACH}/../${OTHER}/logo-abcdef0123456789.png`,
      `${COACH}/sub/logo-abcdef0123456789.png`,
      `${COACH}/logo-.png`,
      `${COACH}/logo-xyz.png`,
      `/${COACH}/logo-abcdef0123456789.png`,
      `${COACH}/script.png`,
      "",
    ]) {
      expect(isLogoPathFor(COACH, bad), bad).toBe(false);
    }
    expect(isLogoPathFor("not-a-uuid", "not-a-uuid/logo-abcdef0123456789.png")).toBe(false);
  });

  it("is case-insensitive about the id, since ids may be shown in either case", () => {
    expect(isLogoPathFor(COACH.toUpperCase(), `${COACH}/logo-abcdef0123456789.png`)).toBe(true);
  });
});

describe("logoPublicUrl", () => {
  it("points at the project's public bucket", () => {
    expect(logoPublicUrl("https://abc.supabase.co", `${COACH}/logo-abcdef0123456789.png`)).toBe(`https://abc.supabase.co/storage/v1/object/public/branding/${COACH}/logo-abcdef0123456789.png`);
    expect(logoPublicUrl("https://abc.supabase.co/rest/v1/", `${COACH}/x.png`)).toContain("https://abc.supabase.co/storage/");
  });
  it("is null when there is nothing to show or nowhere to load it from", () => {
    expect(logoPublicUrl("https://abc.supabase.co", null)).toBeNull();
    expect(logoPublicUrl(undefined, `${COACH}/x.png`)).toBeNull();
    expect(logoPublicUrl("not a url", `${COACH}/x.png`)).toBeNull();
  });
});
