"use client";

import { Trash2Icon } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { deletePhoto } from "@/lib/actions/progress";
import { idle, type ActionState } from "@/lib/actions/action-state";
import type { PhotoView } from "@/lib/data/progress";
import { formatDMY } from "@/lib/format/au";
import { cn } from "@/lib/utils";
import { useConfirmSubmit } from "@/components/shared/confirm";

const poseLabel = (p: string) => p.charAt(0).toUpperCase() + p.slice(1);
const labelFor = (p: PhotoView) => `${formatDMY(p.takenOn)} · ${poseLabel(p.pose)}`;

function Photo({ photo, className }: { photo: PhotoView; className?: string }) {
  if (!photo.url) return <div className={cn("flex aspect-[3/4] items-center justify-center rounded-lg bg-muted text-sm text-muted-foreground", className)}>Photo unavailable</div>;
  // Signed, short-lived URLs from a private bucket: next/image's optimiser can't (and shouldn't) proxy these.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={photo.url} alt={`${poseLabel(photo.pose)} photo from ${formatDMY(photo.takenOn)}`} loading="lazy" className={cn("aspect-[3/4] w-full rounded-lg object-cover", className)} />;
}

function DeleteButton({ photo }: { photo: PhotoView }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(deletePhoto, idle);
  const askThenSubmit = useConfirmSubmit();
  useEffect(() => {
    if (state.status === "error") toast.error(state.message);
  }, [state]);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={photo.id} />
      <Button type="submit" variant="ghost" size="icon-sm" disabled={pending} aria-label={`Delete photo from ${formatDMY(photo.takenOn)}`} onClick={(e) => void askThenSubmit(e, { title: "Delete this photo?", description: "This can't be undone.", confirmLabel: "Delete" })}>
        <Trash2Icon aria-hidden />
      </Button>
    </form>
  );
}

/** Side-by-side comparison of two progress photos (defaults to the first and latest of the same pose). */
export function PhotoCompare({ photos }: { photos: PhotoView[] }) {
  const sorted = [...photos].sort((a, b) => a.takenOn.localeCompare(b.takenOn));
  const latest = sorted[sorted.length - 1];
  const samePose = sorted.filter((p) => p.pose === latest?.pose);
  const [beforeId, setBeforeId] = useState(samePose[0]?.id ?? sorted[0]?.id ?? "");
  const [afterId, setAfterId] = useState(latest?.id ?? "");
  const before = sorted.find((p) => p.id === beforeId);
  const after = sorted.find((p) => p.id === afterId);
  if (sorted.length < 2) return null;

  const select = (id: string, label: string, value: string, set: (v: string) => void) => (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} value={value} onChange={(e) => set(e.target.value)} className="h-11 rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30">
        {sorted.map((p) => (
          <option key={p.id} value={p.id}>
            {labelFor(p)}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <section aria-labelledby="compare-heading" className="grid gap-3">
      <h3 id="compare-heading" className="font-semibold">
        Compare
      </h3>
      <div className="grid grid-cols-2 gap-3">
        {select("compare-before", "Before", beforeId, setBeforeId)}
        {select("compare-after", "After", afterId, setAfterId)}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {before ? <Photo photo={before} /> : null}
        {after ? <Photo photo={after} /> : null}
      </div>
    </section>
  );
}

export function PhotoGallery({ photos, canDelete }: { photos: PhotoView[]; canDelete: boolean }) {
  if (photos.length === 0) return <p className="text-sm text-muted-foreground">No photos yet.</p>;
  return (
    <div className="grid gap-5">
      <PhotoCompare photos={photos} />
      <section aria-labelledby="all-photos-heading" className="grid gap-3">
        <h3 id="all-photos-heading" className="font-semibold">
          All photos
        </h3>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {photos.map((p) => (
            <li key={p.id} className="grid gap-1">
              <Photo photo={p} />
              <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
                <span>{labelFor(p)}</span>
                {canDelete ? <DeleteButton photo={p} /> : null}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
