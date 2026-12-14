import "server-only";
import { UserError } from "@/lib/actions/action-state";
import { DEMO_BLOCKED, demoCategory, demoSizeProblem } from "./policy";
import { takeDemoLimit } from "./rate-limit";

/** Run by every server action before its handler when DEMO_MODE is on (lib/actions/safe-action.ts). */
export async function demoGate(action: string, input: unknown): Promise<void> {
  const blocked = DEMO_BLOCKED[action] ?? demoSizeProblem(action, input);
  if (blocked) throw new UserError(blocked);
  if (!(await takeDemoLimit(demoCategory(action)))) throw new UserError("The demo is busy. Please wait a few minutes and try again.");
}
