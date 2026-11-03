import { notFound } from "next/navigation";
import { Demo } from "./demo";

/** The training calendar (1, 2 and 4 week views, drag and move, muscle heat map) with a made-up program. No database. */
export default function CalendarPreview() {
  if (process.env.NODE_ENV === "production" || process.env.ENABLE_DEV_PREVIEWS !== "1") notFound();
  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <h1 className="mb-4 text-title">Training calendar</h1>
      <Demo />
    </main>
  );
}
