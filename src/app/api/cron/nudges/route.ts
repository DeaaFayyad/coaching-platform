import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getServerEnv } from "@/lib/env.server";
import { runNudgeJob, runTrainingTimeNudges } from "@/lib/jobs/nudges";
import { log } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorised(request: Request, secret: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The hourly trigger for the evening quick-log nudge and the opt-in "usual training time" nudge. Same secret and same rules as the daily job: with no CRON_SECRET the
 * endpoint is switched off. Everything else in the app works without it; only the evening reminder needs an hourly scheduler.
 */
async function handle(request: Request) {
  const secret = getServerEnv().CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "cron_not_configured" }, { status: 503 });
  if (!authorised(request, secret)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, stats: await runNudgeJob(), trainingTime: await runTrainingTimeNudges() });
  } catch (e) {
    log.error("job.nudges.failed", { code: (e as { code?: string })?.code ?? "unknown" });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
