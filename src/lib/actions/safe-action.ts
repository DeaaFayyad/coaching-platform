import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { UserError, type ActionResult, type ActionState } from "@/lib/actions/action-state";
import { demoMode } from "@/lib/env";
import { log } from "@/lib/logger";

export { idle, UserError, type ActionResult, type ActionState } from "@/lib/actions/action-state";

const NEVER_ECHO = /password|confirm|token|secret/i;

function echoValues(input: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (NEVER_ECHO.test(key)) continue;
    if (typeof value === "string") out[key] = value;
    else if (Array.isArray(value)) out[key] = value.filter((v) => typeof v === "string").join(", ");
  }
  return out;
}

/** FormData -> plain object. Repeated keys become arrays; Next's internal `$ACTION_*` fields are dropped. */
export function formDataToObject(formData: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    if (key.startsWith("$ACTION")) continue;
    const values = formData.getAll(key).filter((v): v is string => typeof v === "string");
    out[key] = values.length > 1 ? values : values[0];
  }
  return out;
}

/** The public demo refuses some actions and limits the rest, in one place for all of them (lib/demo/policy.ts). */
async function checkDemo(name: string, input: unknown): Promise<void> {
  if (!demoMode()) return;
  const { demoGate } = await import("@/lib/demo/gate");
  await demoGate(name, input);
}

function errorCode(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as { code?: unknown; name?: unknown };
    if (typeof e.code === "string") return e.code;
    if (typeof e.name === "string") return e.name;
  }
  return "unknown";
}

/**
 * Wraps a Server Action for use with `useActionState`:
 * parse FormData with Zod -> run handler -> map errors to safe state.
 * Handlers authorise themselves (requireCoach / requireClient) and may call `redirect()`.
 */
export function formAction<S extends z.ZodType, T = undefined>(
  name: string,
  schema: S,
  handler: (input: z.output<S>) => Promise<{ message?: string; data?: T } | void>,
) {
  return async function action(_prev: ActionState<T>, formData: FormData): Promise<ActionState<T>> {
    const raw = formDataToObject(formData);
    try {
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        return {
          status: "error",
          message: "Please check the highlighted fields.",
          fieldErrors: z.flattenError(parsed.error).fieldErrors as Record<string, string[]>,
          values: echoValues(raw),
        };
      }
      await checkDemo(name, parsed.data);
      const result = await handler(parsed.data);
      return { status: "success", ...(result ?? {}) };
    } catch (error) {
      unstable_rethrow(error); // redirect(), notFound(), etc. must pass through
      if (error instanceof UserError) {
        return { status: "error", message: error.message, fieldErrors: error.fieldErrors, values: echoValues(raw) };
      }
      log.error(`action.${name}.failed`, { code: errorCode(error) });
      return { status: "error", message: "Something went wrong. Please try again.", values: echoValues(raw) };
    }
  };
}

/**
 * Like formAction, but for actions called directly from client code with a typed object
 * (e.g. saving the program builder, finishing a workout).
 */
export function jsonAction<S extends z.ZodType, T = undefined>(name: string, schema: S, handler: (input: z.output<S>) => Promise<T>) {
  return async function action(input: z.input<S>): Promise<ActionResult<T>> {
    try {
      const parsed = schema.safeParse(input);
      if (!parsed.success) {
        const flat = z.flattenError(parsed.error);
        const first = flat.formErrors[0] ?? Object.values(flat.fieldErrors).flat()[0] ?? "Please check your entries.";
        return { ok: false, message: String(first), fieldErrors: flat.fieldErrors as Record<string, string[]> };
      }
      await checkDemo(name, parsed.data);
      return { ok: true, data: await handler(parsed.data) };
    } catch (error) {
      unstable_rethrow(error);
      if (error instanceof UserError) return { ok: false, message: error.message, fieldErrors: error.fieldErrors };
      log.error(`action.${name}.failed`, { code: errorCode(error) });
      return { ok: false, message: "Something went wrong. Please try again." };
    }
  };
}
