import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";

/** A plain "back" link for the small pages reached from a card on Today. */
export function PageBack({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-muted-foreground underline-offset-4 hover:underline">
      <ArrowLeftIcon className="size-4" aria-hidden /> {label}
    </Link>
  );
}
