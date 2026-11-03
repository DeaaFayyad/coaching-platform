import { SkeletonCard } from "@/components/ds/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

/** A card stack in the shape of Today: a greeting, the big card with its one button, then smaller cards. Shown while any client page loads. */
export default function ClientLoading() {
  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-4 w-24" />
      </div>
      <SkeletonCard className="min-h-48" lines={2} />
      <SkeletonCard lines={3} />
      <SkeletonCard lines={2} />
    </div>
  );
}
