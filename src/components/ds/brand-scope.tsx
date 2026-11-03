import { brandCss } from "@/lib/brand/roles";
import { cn } from "@/lib/utils";

/**
 * Applies a coach's brand colour to everything inside, as colour roles that stay readable in both themes (see
 * lib/brand/roles.ts). The colour is validated before it reaches the style sheet, so only a #rrggbb value can get through.
 */
export function BrandScope({ colour, className, children }: { colour: string | null | undefined; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("brand-scope", className)}>
      <style>{brandCss(colour)}</style>
      {children}
    </div>
  );
}
