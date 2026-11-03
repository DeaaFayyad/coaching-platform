import { SkeletonCard, SkeletonList } from "@/components/ds/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function TrainLoading() {
  return (
    <div className="grid gap-5">
      <Skeleton className="h-8 w-24" />
      <SkeletonCard lines={4} className="min-h-56" />
      <Skeleton className="h-12 w-full rounded-lg" />
      <SkeletonList rows={4} />
    </div>
  );
}
