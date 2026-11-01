import { DatabaseIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Shown instead of a crash when Supabase environment variables haven't been filled in yet. */
export function SetupNotice() {
  return (
    <Card className="mx-auto w-full max-w-lg">
      <CardHeader>
        <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-muted">
          <DatabaseIcon className="size-5" aria-hidden />
        </div>
        <CardTitle>Finish setup</CardTitle>
        <CardDescription>This app needs a Supabase project before it can run.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Create a free Supabase project in the <strong>Sydney (ap-southeast-2)</strong> region.
          </li>
          <li>
            Copy <code className="rounded bg-muted px-1">.env.example</code> to <code className="rounded bg-muted px-1">.env.local</code> and fill in the
            project URL, anon key, service-role key and database connection string.
          </li>
          <li>
            Run <code className="rounded bg-muted px-1">npm run db:migrate</code> then <code className="rounded bg-muted px-1">npm run seed</code>, and restart
            the dev server.
          </li>
        </ol>
        <p className="text-muted-foreground">The README has the full walkthrough.</p>
      </CardContent>
    </Card>
  );
}
