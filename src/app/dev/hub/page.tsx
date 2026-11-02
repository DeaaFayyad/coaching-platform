import { notFound } from "next/navigation";
import Link from "next/link";
import { Hub } from "@/components/hub/hub";
import { previewHub, STORIES, type Story } from "@/lib/stats/preview-fixture";

/**
 * A look at the Progress Hub with made-up data, for checking the design without a database. It exists only when
 * ENABLE_DEV_PREVIEWS=1 AND this is not a production build; anywhere else the route is a 404.
 */
export default async function HubPreview({ searchParams }: { searchParams: Promise<{ story?: string; viewer?: string }> }) {
  if (process.env.NODE_ENV === "production" || process.env.ENABLE_DEV_PREVIEWS !== "1") notFound();
  const q = await searchParams;
  const story = (STORIES as string[]).includes(q.story ?? "") ? (q.story as Story) : "steady";
  const viewer = q.viewer === "coach" ? "coach" : "client";
  return (
    <main className="mx-auto grid max-w-lg gap-5 px-4 py-6">
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Preview options">
        {STORIES.map((s) => (
          <Link key={s} href={`/dev/hub?story=${s}&viewer=${viewer}`} className={`rounded border px-2 py-1 ${s === story ? "bg-primary text-primary-foreground" : ""}`}>
            {s}
          </Link>
        ))}
        <Link href={`/dev/hub?story=${story}&viewer=${viewer === "client" ? "coach" : "client"}`} className="rounded border px-2 py-1">
          view as {viewer === "client" ? "coach" : "client"}
        </Link>
      </nav>
      <Hub d={previewHub(story, viewer)} basePath="/dev/hub" />
    </main>
  );
}
