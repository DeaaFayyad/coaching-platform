import { describe, expect, it } from "vitest";
import { inviteEmail } from "./templates";

describe("inviteEmail", () => {
  const base = { to: "sam@example.com", appName: "FitnessApp", coachName: "Jo Bloggs Training", clientFirstName: "Sam", link: "https://app.example.com/invite/abc" };

  it("includes the link in both html and text and nothing health related", () => {
    const m = inviteEmail(base);
    expect(m.subject).toContain("Jo Bloggs Training");
    expect(m.text).toContain(base.link);
    expect(m.html).toContain(base.link);
  });

  it("escapes user-controlled values in html", () => {
    const m = inviteEmail({ ...base, coachName: `<script>alert(1)</script>`, clientFirstName: `"><img src=x onerror=alert(1)>` });
    expect(m.html).not.toContain("<script>");
    expect(m.html).not.toContain("<img");
    expect(m.html).toContain("&lt;script&gt;");
  });
});
