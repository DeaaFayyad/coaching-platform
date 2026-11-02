import { describe, expect, it } from "vitest";
import { AI_FACTS, aiClientSentence, aiCoachSentence } from "./disclosure";

describe("the AI disclosure", () => {
  it("tells coach and client the same facts: who processes it, where, what is sent and what never is", () => {
    for (const text of [aiCoachSentence, aiClientSentence]) {
      expect(text).toContain(AI_FACTS.processor);
      expect(text).toContain(AI_FACTS.where);
      expect(text).toMatch(/numbers/);
      expect(text).toMatch(/photos/);
      expect(text).toMatch(/Never /);
    }
    expect(aiClientSentence).toMatch(/first name/);
    expect(aiClientSentence).toMatch(/surname/);
    expect(aiCoachSentence).toMatch(/surnames/);
  });

  it("tells both sides that 'Just for me' notes never reach AI, and that AI sees only what the coach can already read", () => {
    expect(aiClientSentence).toMatch(/Just for me.{1,40}never sent to AI/);
    expect(aiCoachSentence).toMatch(/Just for me.{1,40}never sent/);
    expect(aiCoachSentence).toMatch(/already read/);
  });

  it("promises the client no automatic messages and no medical advice, and says they can opt out", () => {
    expect(aiClientSentence).toMatch(/never messages you by itself/);
    expect(aiClientSentence).toMatch(/medical advice/);
    expect(aiClientSentence).toMatch(/switch it off/);
  });
});
