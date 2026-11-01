"use client";

import { CameraIcon, Loader2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { registerPhoto } from "@/lib/actions/progress";
import { PHOTO_BUCKET } from "@/lib/data/progress-constants";
import { ImageError, reencodeImage } from "@/lib/images/reencode";
import { createClient } from "@/lib/supabase/browser";

type Pose = "front" | "side" | "back" | "other";

/**
 * Pick a photo, strip its metadata and shrink it in the browser, upload it straight to the private bucket
 * (storage RLS only lets a client write inside their own folder), then register it.
 */
export function PhotoUploader({ clientId, today }: { clientId: string; today: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pose, setPose] = useState<Pose>("front");
  const [date, setDate] = useState(today);
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function upload(file: File) {
    setError(null);
    startTransition(async () => {
      try {
        const blob = await reencodeImage(file);
        const path = `${clientId}/${crypto.randomUUID()}.jpg`;
        const supabase = createClient();
        const { error: uploadError } = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
        if (uploadError) {
          setError("The upload didn't work. Check your connection and try again.");
          return;
        }
        const res = await callAction(registerPhoto({ path, pose, taken_on: date }));
        if (!res) {
          await supabase.storage.from(PHOTO_BUCKET).remove([path]); // don't leave an orphaned file behind
          return;
        }
        toast.success("Photo saved");
        router.refresh();
      } catch (e) {
        setError(e instanceof ImageError ? e.message : "We couldn't process that photo.");
      } finally {
        if (input.current) input.current.value = "";
      }
    });
  }

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="photo-pose">Pose</Label>
          <select id="photo-pose" value={pose} onChange={(e) => setPose(e.target.value as Pose)} className="h-12 rounded-lg border border-input bg-transparent px-2.5 text-base dark:bg-input/30">
            <option value="front">Front</option>
            <option value="side">Side</option>
            <option value="back">Back</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="photo-date">Date</Label>
          <input id="photo-date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="h-12 rounded-lg border border-input bg-transparent px-2.5 text-base dark:bg-input/30" />
        </div>
      </div>
      <input ref={input} type="file" accept="image/*" className="sr-only" id="photo-file" aria-label="Choose a progress photo" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      <Button type="button" className="h-12 text-base" disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2Icon className="animate-spin" aria-hidden /> : <CameraIcon aria-hidden />} Add a photo
      </Button>
      <p className="text-xs text-muted-foreground">Photos are private to you and your coach. Location and device details are removed from the image before it&apos;s uploaded.</p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
