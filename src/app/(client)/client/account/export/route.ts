import { buildClientExport } from "@/lib/account/export";
import { getCurrentUser } from "@/lib/auth/session";
import { log } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** A signed-in client downloads their own data as a ZIP. It is built from their own session, so it can only hold their data. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user?.profile || user.profile.role !== "client") return new Response(null, { status: 401, headers: { "Cache-Control": "no-store" } });

  const db = await createClient();
  const { data: client } = await db.from("clients").select("id, full_name").eq("profile_id", user.id).maybeSingle();
  if (!client) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

  try {
    const out = await buildClientExport(db, { id: client.id, fullName: client.full_name }, user.id);
    log.info("account.export", { files: Object.keys(out.counts).length });
    return new Response(new Blob([out.zip as BlobPart], { type: "application/zip" }), {
      headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${out.filename}"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    log.error("account.export_failed", { code: (e as { code?: string })?.code ?? "unknown" });
    return new Response("We couldn't build your export. Please try again.", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
