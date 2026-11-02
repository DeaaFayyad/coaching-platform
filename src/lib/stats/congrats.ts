import type { MilestoneKind } from "./milestones";

/**
 * A starting point for a coach's congratulations, in their hands to edit and send (nothing here sends). Warm and specific,
 * about the client's own effort; it never compares them with anyone, never asks for more, and never mentions weight.
 */
export function congratsDraft(m: { kind: MilestoneKind; title: string; detail: string }, firstName: string): string {
  const hi = `Hey ${firstName},`;
  switch (m.kind) {
    case "pr":
      return `${hi} I saw the new PR (${m.title.replace(/^New PR:\s*/, "")}). Brilliant work. That's your consistency showing up on the bar.`;
    case "sessions":
      return `${hi} that's your ${m.title.replace(/^Your\s+/, "").replace(/\s+workout$/, "")} workout done. That kind of reliability is what makes the difference. Proud of you.`;
    case "kg":
      return `${hi} you've now lifted ${m.title.replace(/\s+lifted in total$/, "")} in total. Every session added to that. Great work.`;
    case "streak":
      return `${hi} ${m.title.toLowerCase()}. Consistency is the whole game and you're playing it well.`;
    case "checkpoint":
      return `${hi} ${m.title.toLowerCase().replace("with your coach", "together")}. I've loved watching your progress. Keep going, you're building something good.`;
    case "comeback":
      return `${hi} great to see you back in the gym. Getting back to it is the hardest session, and you did it. Welcome back.`;
    case "checkins":
      return `${hi} that's your ${m.title.replace(/\s+check-in$/, "")} check-in. Thanks for keeping me in the loop. It really helps me look after you.`;
    case "early":
      return `${hi} ${m.title.replace(/^Your\s+/, "your ").toLowerCase()} is done. Great start. Shout if you want anything explained.`;
    default:
      return `${hi} ${m.title}. Well done.`;
  }
}
