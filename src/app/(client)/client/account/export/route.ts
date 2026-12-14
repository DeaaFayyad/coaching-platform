import { buildClientExport } from "@/lib/account/export";
import { getCurrentUser } from "@/lib/auth/session";
import { isDemoEmail } from "@/lib/demo/constants";
import { appUrl, demoMode } from "@/lib/env";
import { log } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";
import { grantDownload } from "@/lib/video/playback";
import { storedAsset } from "@/lib/video/store";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** A signed-in client downloads their own data as a ZIP. It is built from their own session, so it can only hold their data. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user?.profile || user.profile.role !== "client") return new Response(null, { status: 401, headers: { "Cache-Control": "no-store" } });
  // The public demo only ever hands out a made-up person's made-up data, and not many times an hour.
  if (demoMode()) {
    const { takeDemoLimit } = await import("@/lib/demo/rate-limit");
    if (!isDemoEmail(user.email)) return new Response(null, { status: 403, headers: { "Cache-Control": "no-store" } });
    if (!(await takeDemoLimit("export"))) return new Response("The demo is busy. Please try again later.", { status: 429, headers: { "Cache-Control": "no-store" } });
  }

  const db = await createClient();
  const { data: client } = await db.from("clients").select("id, full_name").eq("profile_id", user.id).maybeSingle();
  if (!client) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

  try {
    const out = await buildClientExport(db, { id: client.id, fullName: client.full_name }, user.id, new Date(), async (videoId) => {
      const link = await grantDownload(db, videoId, storedAsset, 24 * 3600);
      // The mock provider's links are paths on this site.
      return link && link !== "preparing" ? { ...link, url: new URL(link.url, appUrl()).toString() } : link;
    });
    log.info("account.export", { files: Object.keys(out.counts).length });
    return new Response(new Blob([out.zip as BlobPart], { type: "application/zip" }), {
      headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${out.filename}"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    log.error("account.export_failed", { code: (e as { code?: string })?.code ?? "unknown" });
    return new Response("We couldn't build your export. Please try again.", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
