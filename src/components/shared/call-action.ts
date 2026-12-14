import { toast } from "sonner";
import type { ActionResult } from "@/lib/actions/action-state";

/**
 * Await a programmatic server action from a client component: failures become a toast and `null`,
 * success returns the data wrapped so that `undefined` results (void actions) are still distinguishable.
 */
export async function callAction<T>(promise: Promise<ActionResult<T>>, opts: { success?: string } = {}): Promise<{ data: T } | null> {
  try {
    const result = await promise;
    if (!result.ok) {
      toast.error(result.message);
      return null;
    }
    if (opts.success) toast.success(opts.success);
    return { data: result.data };
  } catch {
    toast.error("Something went wrong. Please try again.");
    return null;
  }
}
