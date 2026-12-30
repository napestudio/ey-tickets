import { Skeleton } from "@/components/ui/skeleton";
import {
  CardGridSkeleton,
  PageHeaderSkeleton,
} from "@/components/dashboard/skeletons/page-skeletons";

export default function Loading() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeaderSkeleton />
      <CardGridSkeleton count={6} className="h-24" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-72 rounded-lg" />
        <Skeleton className="h-72 rounded-lg" />
      </div>
    </div>
  );
}
