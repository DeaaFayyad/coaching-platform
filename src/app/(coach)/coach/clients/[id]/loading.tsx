import { SkeletonCard, SkeletonList } from "@/components/ds/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

/** The client page's shape: name and tabs along the top, a wide column and a narrow rail. */
export default function ClientPageLoading() {
  return (
    <div className="grid gap-6">
      <div className="grid gap-3">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-64 max-w-full" />
        <div className="flex gap-3 border-b pb-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-5 w-16" />
          ))}
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="grid gap-4">
          <SkeletonCard lines={4} className="min-h-44" />
          <SkeletonCard lines={5} className="min-h-56" />
          <SkeletonCard lines={3} />
        </div>
        <div className="grid content-start gap-4">
          <SkeletonCard lines={3} />
          <SkeletonList rows={2} />
          <SkeletonCard lines={3} />
        </div>
      </div>
    </div>
  );
}
