import { DEMO_BANNER_TEXT } from "@/lib/demo/constants";

/** Shown on every page of the public demo (the root layout). */
export function DemoBanner() {
  return (
    <p role="note" className="border-b bg-amber-100 px-4 py-1.5 text-center text-sm font-medium text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      {DEMO_BANNER_TEXT}
    </p>
  );
}
