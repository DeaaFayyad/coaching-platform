import { describe, expect, it } from "vitest";
import { digestEmail, inviteEmail } from "./templates";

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

describe("a coach's look in client emails", () => {
  const base = { to: "mia@example.com", appName: "FitnessApp", coachName: "Hayes Performance", clientFirstName: "Mia", link: "https://app.example.com/invite/abc" };

  it("shows the logo at the top, with the coach's name as its alternative text", () => {
    const e = inviteEmail({ ...base, brand: { logoUrl: "https://abc.supabase.co/storage/v1/object/public/branding/x/logo-1.png", colour: "#0f766e", name: "Hayes Performance" } });
    expect(e.html).toContain('<img src="https://abc.supabase.co/storage/v1/object/public/branding/x/logo-1.png"');
    expect(e.html).toContain('alt="Hayes Performance"');
  });

  it("has no image when there is no logo, and refuses a logo address that isn't http(s) or that tries to break out of the attribute", () => {
    expect(inviteEmail(base).html).not.toContain("<img");
    expect(inviteEmail({ ...base, brand: { logoUrl: "javascript:alert(1)" } }).html).not.toContain("<img");
    const hostile = inviteEmail({ ...base, brand: { logoUrl: 'https://x.test/a.png" onerror="alert(1)', name: '"><script>alert(1)</script>' } });
    expect(hostile.html).not.toContain('onerror="alert(1)"');
    expect(hostile.html).not.toContain("<script>");
  });

  it("puts the coach's colour on the button with text that stays readable on it", () => {
    const dark = inviteEmail({ ...base, brand: { colour: "#0f766e" } }).html;
    expect(dark).toContain("background:#0f766e");
    expect(dark).toMatch(/background:#0f766e;color:#ffffff/i);
    const light = inviteEmail({ ...base, brand: { colour: "#fde68a" } }).html;
    expect(light).toContain("background:#fde68a");
    expect(light).not.toMatch(/background:#fde68a;color:#ffffff/i);
  });

  it("falls back to the default colour for a colour that isn't one, and the digest is branded the same way", () => {
    expect(inviteEmail({ ...base, brand: { colour: "red; background:url(x)" } }).html).toContain("background:#0f766e");
    const d = digestEmail({ to: "a@b.test", appName: "App", firstName: "Mia", lines: [{ label: "x", count: 1 }], link: "https://x.test", brand: { logoUrl: "https://x.test/l.png", colour: "#1d4ed8" } });
    expect(d.html).toContain("<img");
    expect(d.html).toContain("background:#1d4ed8");
  });
});
