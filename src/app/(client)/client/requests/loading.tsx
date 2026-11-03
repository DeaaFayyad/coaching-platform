import { SkeletonCard, SkeletonList } from "@/components/ds/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function RequestsLoading() {
  return (
    <div className="grid gap-5">
      <Skeleton className="h-4 w-16" />
      <div className="grid gap-2">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-4 w-56" />
      </div>
      <SkeletonCard lines={3} />
      <SkeletonList rows={3} />
    </div>
  );
}
