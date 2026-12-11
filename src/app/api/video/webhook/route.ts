import { NextResponse } from "next/server";
import { log } from "@/lib/logger";
import { providerFor } from "@/lib/video/provider";
import { applyWebhookEvent } from "@/lib/video/store";

export const dynamic = "force-dynamic";

/**
 * The video provider tells us something changed. The signature is checked on the raw body before anything else; the payload
 * is only used to find the video, whose state is then read from the provider.
 */
export async function POST(request: Request) {
  const name = request.headers.has("mux-signature") ? "mux" : request.headers.has("mock-signature") ? "mock" : null;
  const provider = name ? providerFor(name) : null;
  const result = provider ? await provider.handleWebhook(request) : null;
  if (!result?.verified) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  if (result.event) {
    try {
      await applyWebhookEvent(result.event);
    } catch (e) {
      // A 500 makes the provider send it again.
      log.error("video.webhook_failed", { code: (e as { code?: string })?.code ?? "unknown", type: result.event.type });
      return NextResponse.json({ ok: false }, { status: 500 });
    }
  }
  return NextResponse.json({ ok: true });
}
