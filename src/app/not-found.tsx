import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="text-5xl font-semibold tracking-tight">404</p>
      <h1 className="text-lg font-semibold">We couldn&apos;t find that page</h1>
      <p className="text-sm text-muted-foreground">It may have moved, or you may not have access to it.</p>
      <Link href="/" className={buttonVariants()}>
        Go home
      </Link>
    </main>
  );
}
