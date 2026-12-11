import { after, NextResponse } from "next/server";
import { log } from "@/lib/logger";
import { MOCK_CHUNK_BYTES } from "@/lib/video/mock";
import { currentVideoMode, getMockProvider } from "@/lib/video/provider";
import { VideoProviderError } from "@/lib/video/types";
import { applyWebhookEvent } from "@/lib/video/store";

export const dynamic = "force-dynamic";

/**
 * The mock provider's upload address: the same chunked PUT with Content-Range that Mux takes, answering 308 until the whole
 * file is in. The signed token in the address is the only authority, as it is with a real upload URL. Off unless the mock is on.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (currentVideoMode() !== "mock") return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { id } = await params;
  const provider = getMockProvider();
  if (!(await provider.checkToken(new URL(request.url).searchParams.get("token"), id, "upload"))) return NextResponse.json({ error: "unauthorised" }, { status: 401 });

  const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(request.headers.get("content-range") ?? "");
  if (!range) return NextResponse.json({ error: "bad_range" }, { status: 400 });
  const data = new Uint8Array(await request.arrayBuffer());
  if (data.byteLength > MOCK_CHUNK_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 });

  try {
    const result = await provider.receiveChunk(id, { start: Number(range[1]), end: Number(range[2]), total: Number(range[3]) }, data);
    if (!result.complete) return new Response(null, { status: 308, headers: result.received > 0 ? { Range: `bytes=0-${result.received - 1}` } : {} });
    // Like the real thing, say so by signed webhook once "processing" is over.
    after(async () => {
      try {
        await new Promise((done) => setTimeout(done, provider.processingMs + 50));
        const signed = await provider.handleWebhook(await provider.webhookRequest("video.upload.asset_created", { id, asset_id: result.assetId! }));
        if (signed.verified && signed.event) await applyWebhookEvent(signed.event);
      } catch (e) {
        log.warn("video.mock_webhook_failed", { code: (e as { code?: string })?.code ?? "unknown" });
      }
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof VideoProviderError) return NextResponse.json({ error: e.code }, { status: e.status ?? 400 });
    throw e;
  }
}
