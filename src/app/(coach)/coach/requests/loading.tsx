import { SkeletonList, SkeletonStat } from "@/components/ds/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

/** A page title, a strip of headline numbers and a list: the shape of most coach screens. Shown while any coach page loads. */
export default function RequestsLoading() {
  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <SkeletonStat />
        <SkeletonStat />
        <SkeletonStat />
      </div>
      <SkeletonList rows={5} />
    </div>
  );
}
