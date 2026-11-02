import type { Metadata } from "next";
import { Hub } from "@/components/hub/hub";
import { MetricsForm } from "@/components/progress/metrics-form";
import { PhotoUploader } from "@/components/progress/photo-uploader";
import { ProgressView } from "@/components/progress/progress-view";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireClient } from "@/lib/auth/session";
import { getHub } from "@/lib/data/hub";
import { todayIn } from "@/lib/format/au";
import { parseRange } from "@/lib/stats/range";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Progress" };

export default async function ProgressPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const ctx = await requireClient();
  const query = await searchParams;
  const today = todayIn(ctx.profile.timezone);
  const supabase = await createClient();
  const hub = await getHub(supabase, {
    clientId: ctx.client.id,
    viewer: "client",
    firstName: ctx.client.full_name.split(/\s+/)[0],
    coachName: ctx.coachName,
    startDate: ctx.client.start_date,
    today,
    range: parseRange(query.range),
  });

  return (
    <div className="grid gap-5">
      <Hub d={hub} basePath="/client/progress" />

      <Card>
        <CardHeader>
          <CardTitle>Log weight or measurements</CardTitle>
          <CardDescription>Logging the same day again updates it.</CardDescription>
        </CardHeader>
        <CardContent>
          <MetricsForm today={today} />
        </CardContent>
      </Card>

      <ProgressView data={hub.progress} canDeletePhotos hideWeight />

      <Card>
        <CardHeader>
          <CardTitle>Add a progress photo</CardTitle>
        </CardHeader>
        <CardContent>
          <PhotoUploader clientId={ctx.client.id} today={today} />
        </CardContent>
      </Card>
    </div>
  );
}
