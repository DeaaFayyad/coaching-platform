import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getServerEnv } from "@/lib/env.server";
import { runDailyJob } from "@/lib/jobs/daily";
import { log } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorised(request: Request, secret: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The daily job's trigger. Vercel Cron sends `Authorization: Bearer $CRON_SECRET` on a GET; `npm run jobs:daily`
 * and any other scheduler can do the same. With no CRON_SECRET configured the endpoint is switched off entirely.
 */
async function handle(request: Request) {
  const secret = getServerEnv().CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "cron_not_configured" }, { status: 503 });
  if (!authorised(request, secret)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, stats: await runDailyJob() });
  } catch (e) {
    log.error("job.daily.failed", { code: (e as { code?: string })?.code ?? "unknown" });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
