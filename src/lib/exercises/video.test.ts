import { describe, expect, it } from "vitest";
import { parseVideoLink } from "./video";

describe("a coach's demo video link", () => {
  it("recognises YouTube and Vimeo in their usual forms", () => {
    for (const u of ["https://www.youtube.com/watch?v=abc123", "https://youtu.be/abc123", "https://m.youtube.com/watch?v=abc", "https://www.youtube.com/shorts/abc"]) expect(parseVideoLink(u)?.provider, u).toBe("youtube");
    for (const u of ["https://vimeo.com/123456", "https://player.vimeo.com/video/123456"]) expect(parseVideoLink(u)?.provider, u).toBe("vimeo");
    expect(parseVideoLink("https://vimeo.com/123456")?.label).toBe("Vimeo");
  });
  it("accepts any other https link, labelled with its site", () => {
    expect(parseVideoLink("https://www.example.com/clip.mp4")).toEqual({ provider: "link", label: "example.com", url: "https://www.example.com/clip.mp4" });
  });
  it("refuses anything that is not https, and anything that is not a link", () => {
    for (const bad of ["http://youtu.be/abc", "javascript:alert(1)", "data:text/html,<script>", "ftp://x.com/v", "not a link", "", "   ", null, undefined]) expect(parseVideoLink(bad as string | null | undefined), String(bad)).toBeNull();
  });
});
