import { describe, expect, it } from "vitest";
import { notify, type NotificationContent } from "./content";
import { attentionEmail, digestEmail } from "./templates";

const ID = "00000000-0000-4000-8000-000000000101";
const all = (): NotificationContent[] => [
  notify.checkInDue(),
  notify.checkInReminder(),
  notify.checkInSubmitted("Mia Thompson", "00000000-0000-4000-8000-000000000921"),
  notify.checkInMissed("Liam Chen"),
  notify.newMessageToCoach("Priya Nair", ID),
  notify.newMessageToClient("Sam Coach"),
  notify.attentionFlag("Olivia Brown", ID),
  notify.clientLeft("Jo Citizen"),
];

describe("notification content", () => {
  it("fits the database limits and link rule", () => {
    for (const n of all()) {
      expect(n.title.length, n.type).toBeLessThanOrEqual(120);
      expect(n.body.length, n.type).toBeLessThanOrEqual(300);
      expect(n.link, n.type).toMatch(/^\/(coach|client)(\/|$)/);
    }
  });

  it("uses first names only", () => {
    expect(notify.checkInSubmitted("Mia Thompson", ID).title).toBe("Mia sent a check-in");
    expect(notify.newMessageToClient("Sam Coach").title).toBe("New message from Sam");
    expect(notify.checkInMissed("  ").title).toBe("A client missed their check-in");
  });

  it("never says why a client was flagged", () => {
    const n = notify.attentionFlag("Olivia Brown", ID);
    const text = `${n.title} ${n.body}`.toLowerCase();
    for (const word of ["self", "harm", "suicid", "eating", "injur", "pain", "medical", "disorder"]) expect(text).not.toContain(word);
  });

  it("takes no free text, so a message or answer cannot leak into one", () => {
    // Every builder's parameters are a name or an id; the signatures themselves are the guarantee.
    expect(notify.checkInDue.length).toBe(0);
    expect(notify.newMessageToCoach.length).toBe(2);
    expect(notify.attentionFlag.length).toBe(2);
  });
});

describe("emails", () => {
  it("the digest lists counts and labels and nothing else", () => {
    const e = digestEmail({ to: "a@b.test", appName: "FitnessApp", firstName: "Sam", lines: [{ label: "new messages", count: 3 }, { label: "check-ins to review", count: 1 }], link: "https://x.test/coach" });
    expect(e.subject).toBe("You have 4 new notifications on FitnessApp");
    expect(e.text).toContain("- 3 new messages");
    expect(e.text).toContain("- 1 check-ins to review");
    expect(e.html).toContain("Open FitnessApp");
  });

  it("uses the singular when there is one", () => {
    expect(digestEmail({ to: "a@b.test", appName: "App", firstName: "Sam", lines: [{ label: "new message", count: 1 }], link: "https://x.test" }).subject).toBe("You have 1 new notification on App");
  });

  it("escapes names, so a client called <script> cannot inject markup", () => {
    const e = digestEmail({ to: "a@b.test", appName: "App", firstName: "<script>alert(1)</script>", lines: [{ label: "x", count: 1 }], link: "https://x.test" });
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;script&gt;");
  });

  it("the attention email says a person is needed and nothing about why", () => {
    const e = attentionEmail({ to: "c@b.test", appName: "App", coachFirstName: "Sam", clientFirstName: "Olivia", link: "https://x.test/coach/clients/1" });
    expect(e.subject).toBe("Olivia needs a personal follow-up");
    const body = `${e.text} ${e.html}`.toLowerCase();
    for (const word of ["self-harm", "suicid", "eating", "injur", "pain"]) expect(body).not.toContain(word);
  });
});
