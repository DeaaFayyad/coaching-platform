import { SkeletonCard } from "@/components/ds/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function ProgramLoading() {
  return (
    <div className="grid gap-5">
      <Skeleton className="h-4 w-20" />
      <Skeleton className="h-10 w-72 max-w-full" />
      <div className="flex gap-2">
        <Skeleton className="h-9 w-24 rounded-lg" />
        <Skeleton className="h-9 w-24 rounded-lg" />
      </div>
      <SkeletonCard lines={4} className="min-h-48" />
      <SkeletonCard lines={4} className="min-h-48" />
    </div>
  );
}
