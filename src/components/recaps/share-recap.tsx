"use client";

import { plural } from "@/lib/format/plural";
import { DownloadIcon, Loader2Icon, Share2Icon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { recordRecapShare } from "@/lib/actions/recaps";
import { canvasToBlob, drawRecap, loadImage, SIZES, type SizeKey } from "@/lib/recaps/draw";
import { cardLines, periodLabel, type PhotoChoice } from "@/lib/recaps/lines";
import type { RecapStats } from "@/lib/recaps/stats";
import { DEFAULT_SHARE, type ShareOptions } from "@/lib/recaps/view";
import { formatDMY } from "@/lib/format/au";
import { RecapCardPreview, type Brand } from "./recap-card";

const OPTION_LABELS: { key: keyof ShareOptions; label: string; hint?: string }[] = [
  { key: "sessions", label: "Workouts" },
  { key: "totalLifted", label: "Total lifted" },
  { key: "strength", label: "Strength gain" },
  { key: "consistency", label: "Good weeks" },
  { key: "milestones", label: "Milestones" },
  { key: "photos", label: "My before and after photos", hint: "Off unless you turn it on" },
  { key: "weight", label: "My body weight (7-day average)", hint: "Off unless you turn it on" },
];

/**
 * The client chooses what goes on the card and then saves or shares an image. Photos and body weight are off until they turn
 * them on. The image is made in their own browser; the only thing the app keeps is a count of how many times it was shared.
 */
export function ShareRecap({ recapId, stats, caption, brand, firstName, photoPair, coachName }: { recapId: string; stats: RecapStats; caption: string; brand: Brand; firstName: string; photoPair: { then: PhotoChoice; now: PhotoChoice } | null; coachName: string }) {
  const [options, setOptions] = useState<ShareOptions>(DEFAULT_SHARE);
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  const canShareFiles = typeof navigator !== "undefined" && typeof navigator.canShare === "function";
  const lines = cardLines(stats, options);

  async function render(size: SizeKey): Promise<Blob> {
    const canvas = document.createElement("canvas");
    let logo: HTMLImageElement | null = null;
    if (brand.logoUrl) logo = await loadImage(brand.logoUrl).catch(() => null);
    let photos: Parameters<typeof drawRecap>[1]["photos"] = null;
    if (options.photos && photoPair?.then.url && photoPair.now.url) {
      try {
        const [a, b] = await Promise.all([loadImage(photoPair.then.url), loadImage(photoPair.now.url)]);
        photos = { then: a, now: b, thenLabel: formatDMY(photoPair.then.takenOn), nowLabel: formatDMY(photoPair.now.takenOn) };
      } catch {
        toast.message("We couldn't load your photos, so the image was made without them.");
      }
    }
    drawRecap(canvas, { size, colour: brand.colour, coachName: brand.name, logo, title: `${firstName}'s ${plural(stats.dayNumber, "day")}`, subtitle: periodLabel(stats), lines, caption, photos });
    return canvasToBlob(canvas);
  }

  function run(kind: "save-feed" | "save-story" | "share") {
    setBusy(kind);
    start(async () => {
      try {
        const size: SizeKey = kind === "save-story" ? "story" : "feed";
        const blob = await render(size);
        const name = `${firstName.toLowerCase()}-${stats.dayNumber}-day-recap-${size}.png`;
        if (kind === "share") {
          const file = new File([blob], name, { type: "image/png" });
          if (!navigator.canShare?.({ files: [file] })) {
            toast.message("Sharing isn't available here. Save the image instead.");
            return;
          }
          await navigator.share({ files: [file], title: `${stats.dayNumber}-day recap`, text: caption });
        } else {
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = name;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 10_000);
        }
        await callAction(recordRecapShare({ id: recapId }));
      } catch (e) {
        // Closing the share sheet is not an error.
        if (!(e instanceof DOMException && e.name === "AbortError")) toast.error("We couldn't make the image. Please try again.");
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <div className="grid gap-5">
      <RecapCardPreview stats={stats} caption={caption} options={options} brand={brand} firstName={firstName} />

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">What goes on it?</legend>
        {OPTION_LABELS.filter((o) => (o.key !== "photos" || photoPair) && (o.key !== "weight" || stats.weight)).map((o) => (
          <div key={o.key} className="relative flex min-h-12 items-start gap-3 rounded-xl border p-3">
            <input id={`opt-${o.key}`} type="checkbox" checked={options[o.key]} onChange={(e) => setOptions((p) => ({ ...p, [o.key]: e.target.checked }))} aria-describedby={o.hint ? `opt-${o.key}-hint` : undefined} className="mt-0.5 size-5" />
            <div className="grid text-sm">
              <label htmlFor={`opt-${o.key}`} className="cursor-pointer font-medium after:absolute after:inset-0 after:content-['']">
                {o.label}
              </label>
              {o.hint ? (
                <span id={`opt-${o.key}-hint`} className="text-xs text-muted-foreground">
                  {o.hint}
                </span>
              ) : null}
            </div>
          </div>
        ))}
        <p className="text-xs text-muted-foreground">{coachName.split(/\s+/)[0]} can see how many times you&apos;ve shared this, and nothing else: not what you included, and not where it went.</p>
      </fieldset>

      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="button" className="h-12 text-base" onClick={() => run("save-feed")} disabled={busy !== null || lines.length === 0} aria-busy={busy === "save-feed"}>
          {busy === "save-feed" ? <Loader2Icon className="animate-spin" aria-hidden /> : <DownloadIcon aria-hidden />} Save for my feed
        </Button>
        <Button type="button" variant="outline" className="h-12 text-base" onClick={() => run("save-story")} disabled={busy !== null || lines.length === 0} aria-busy={busy === "save-story"}>
          {busy === "save-story" ? <Loader2Icon className="animate-spin" aria-hidden /> : <DownloadIcon aria-hidden />} Save for my story
        </Button>
        {canShareFiles ? (
          <Button type="button" variant="secondary" className="h-12 text-base sm:col-span-2" onClick={() => run("share")} disabled={busy !== null || lines.length === 0} aria-busy={busy === "share"}>
            {busy === "share" ? <Loader2Icon className="animate-spin" aria-hidden /> : <Share2Icon aria-hidden />} Share…
          </Button>
        ) : null}
        <p className="text-xs text-muted-foreground sm:col-span-2">
          Feed is {SIZES.feed.width} × {SIZES.feed.height}; story is {SIZES.story.width} × {SIZES.story.height}.
        </p>
      </div>
    </div>
  );
}
