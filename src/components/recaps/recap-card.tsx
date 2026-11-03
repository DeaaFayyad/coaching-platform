import { plural } from "@/lib/format/plural";
import Image from "next/image";
import { cardLines, periodLabel } from "@/lib/recaps/lines";
import type { RecapStats } from "@/lib/recaps/stats";
import type { ShareOptions } from "@/lib/recaps/view";

export interface Brand {
  name: string;
  colour: string;
  logoUrl: string | null;
}

/**
 * The recap as it looks on screen (the downloadable image is drawn from the same figures). White on dark with the coach's
 * colour as an accent, so it reads well whatever colour they chose, and every figure is also real text for screen readers.
 */
export function RecapCardPreview({ stats, caption, options, brand, firstName }: { stats: RecapStats; caption: string; options: ShareOptions; brand: Brand; firstName: string }) {
  const lines = cardLines(stats, options);
  return (
    <figure className="overflow-hidden rounded-2xl bg-[#0e1014] text-white shadow-sm" style={{ borderTop: `6px solid ${brand.colour}` }} aria-label={`${firstName}'s ${stats.dayNumber}-day recap`}>
      <div className="grid gap-5 p-6">
        <div className="flex items-center gap-3">
          {brand.logoUrl ? <Image src={brand.logoUrl} alt="" width={44} height={44} unoptimized className="size-11 rounded-lg object-cover" /> : null}
          <span className="font-semibold">{brand.name}</span>
        </div>
        <div className="grid gap-1">
          <p className="text-3xl font-extrabold leading-tight">
            {firstName}&apos;s {plural(stats.dayNumber, "day")}
          </p>
          <p className="text-sm text-[#b7bdc9]">{periodLabel(stats)}</p>
          <span aria-hidden className="mt-2 h-1.5 w-16 rounded" style={{ background: brand.colour }} />
        </div>
        <dl className="grid gap-4">
          {lines.map((l) => (
            <div key={l.key} className="grid gap-0.5">
              <dd className="order-1 text-4xl font-extrabold leading-none tabular-nums">{l.value}</dd>
              <dt className="order-2 text-base text-[#e5e8ef]">{l.label}</dt>
              {l.note ? <dd className="order-3 text-sm text-[#9aa1b0]">{l.note}</dd> : null}
            </div>
          ))}
          {lines.length === 0 ? <p className="text-sm text-[#b7bdc9]">Nothing selected yet.</p> : null}
        </dl>
        <blockquote className="border-l-4 pl-4 text-lg leading-snug" style={{ borderColor: brand.colour }}>
          {caption}
        </blockquote>
      </div>
    </figure>
  );
}
