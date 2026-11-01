import type { Metadata } from "next";
import { MetricsForm } from "@/components/progress/metrics-form";
import { PhotoUploader } from "@/components/progress/photo-uploader";
import { ProgressView } from "@/components/progress/progress-view";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireClient } from "@/lib/auth/session";
import { getProgress } from "@/lib/data/progress";
import { todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Progress" };

export default async function ProgressPage() {
  const ctx = await requireClient();
  const today = todayIn(ctx.profile.timezone);
  const supabase = await createClient();
  const data = await getProgress(supabase, ctx.client.id);

  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">Progress</h1>

      <Card>
        <CardHeader>
          <CardTitle>Log weight or measurements</CardTitle>
          <CardDescription>Logging the same day again updates it.</CardDescription>
        </CardHeader>
        <CardContent>
          <MetricsForm today={today} />
        </CardContent>
      </Card>

      <ProgressView data={data} canDeletePhotos />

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
