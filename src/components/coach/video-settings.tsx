import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { VIDEO_LIMITS } from "@/lib/config";
import { plural } from "@/lib/format/plural";
import { createClient } from "@/lib/supabase/server";

/** This month's video use, and what the coach should know about where videos live. */
export async function VideoSettings({ coachId }: { coachId: string }) {
  const supabase = await createClient();
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const { data } = await supabase.from("video_cost_log").select("minutes, est_cost_usd, kind").eq("coach_id", coachId).gte("created_at", from).limit(2000);
  const rows = data ?? [];
  const minutes = Math.ceil(rows.filter((r) => r.kind === "processing").reduce((n, r) => n + Number(r.minutes), 0));
  const cost = rows.reduce((n, r) => n + Number(r.est_cost_usd), 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Video reviews</CardTitle>
        <CardDescription>
          This month: {minutes} of {VIDEO_LIMITS.monthlyMinutesPerCoach} recording minutes
          {cost > 0 ? `, estimated provider cost about US$${cost.toFixed(2)}` : ""}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Only you and the client a video is for can watch it. There are no public links.</li>
          <li>Videos, captions and transcripts can hold health information. They are stored by the video provider, outside Australia.</li>
          <li>
            Videos are kept for {plural(VIDEO_LIMITS.retentionMonths, "month")}. You are told {plural(VIDEO_LIMITS.retentionNoticeDays, "day")} before one is removed, and can keep it longer.
          </li>
          <li>Captions and transcripts are made for every video, for accessibility. For a client you have excluded from AI there is no drafted summary, action items or chapters.</li>
        </ul>
      </CardContent>
    </Card>
  );
}
