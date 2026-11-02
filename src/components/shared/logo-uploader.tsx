"use client";

import { ImageIcon, Loader2Icon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { removeLogo, setLogo } from "@/lib/actions/account";
import { LOGO_BUCKET, logoObjectPath } from "@/lib/brand/logo";
import { ImageError, reencodeLogo } from "@/lib/images/reencode";
import { createClient } from "@/lib/supabase/browser";

/**
 * Choose a logo: it is redrawn and shrunk in the browser (so what is uploaded is pixels only), put in the coach's own
 * folder of the public branding bucket, then saved on the coach. Separate from the branding form, which saves text.
 */
export function LogoUploader({ coachId, logoUrl }: { coachId: string; logoUrl: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function upload(file: File) {
    setError(null);
    startTransition(async () => {
      try {
        const { blob, mime } = await reencodeLogo(file);
        const token = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
        const path = logoObjectPath(coachId, mime, token);
        const supabase = createClient();
        const { error: uploadError } = await supabase.storage.from(LOGO_BUCKET).upload(path, blob, { contentType: mime, upsert: false });
        if (uploadError) {
          setError("The upload didn't work. Check your connection and try again.");
          return;
        }
        const res = await callAction(setLogo({ path }));
        if (!res) {
          await supabase.storage.from(LOGO_BUCKET).remove([path]); // don't leave an orphaned file behind
          return;
        }
        toast.success("Logo saved");
        router.refresh();
      } catch (e) {
        setError(e instanceof ImageError ? e.message : "We couldn't process that image.");
      } finally {
        if (input.current) input.current.value = "";
      }
    });
  }

  function remove() {
    startTransition(async () => {
      if (await callAction(removeLogo({}), { success: "Logo removed" })) router.refresh();
    });
  }

  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">Logo (optional)</p>
      <div className="flex items-center gap-3">
        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-white">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- a small public image from the project's own bucket
            <img src={logoUrl} alt="Your current logo" className="size-full object-contain" />
          ) : (
            <ImageIcon className="size-6 text-muted-foreground" aria-hidden />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" id="logo-file" aria-label="Choose a logo image" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <Button type="button" variant="outline" disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
            {busy ? <Loader2Icon className="animate-spin" aria-hidden /> : null} {logoUrl ? "Replace logo" : "Upload a logo"}
          </Button>
          {logoUrl ? (
            <Button type="button" variant="ghost" disabled={busy} onClick={remove}>
              <Trash2Icon aria-hidden /> Remove
            </Button>
          ) : null}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">PNG, JPEG or WebP. It&apos;s resized in your browser (longest side 512 px) and shown in your clients&apos; app header and in emails. A square logo on a plain background works best.</p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
