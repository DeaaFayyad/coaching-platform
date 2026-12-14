/**
 * What server actions hand back, and the error they throw for a message the user may see. Kept apart from the wrappers
 * (safe-action.ts) so client components can import it without pulling server code into the browser.
 */
/**
 * State returned to `useActionState` forms. User-facing messages are generic on purpose:
 * details that might contain client data stay out of responses and logs.
 */
export type ActionState<T = undefined> =
  | { status: "idle" }
  | { status: "success"; message?: string; data?: T }
  | {
      status: "error";
      message: string;
      fieldErrors?: Record<string, string[] | undefined>;
      /** Submitted text values (never passwords) so forms can re-populate after React resets them. */
      values?: Record<string, string>;
    };

/** Result of a programmatic (non-form) action called from client code with a plain object. */
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; message: string; fieldErrors?: Record<string, string[] | undefined> };

export const idle: ActionState<never> = { status: "idle" };

/** Throw from a handler to show a safe, specific message to the user. */
export class UserError extends Error {
  constructor(
    message: string,
    public readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "UserError";
  }
}
