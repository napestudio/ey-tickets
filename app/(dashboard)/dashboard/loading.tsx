import {
  CardGridSkeleton,
  PageHeaderSkeleton,
} from "@/components/dashboard/skeletons/page-skeletons";

// Default for every dashboard route without its own loading.tsx.
export default function Loading() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeaderSkeleton />
      <CardGridSkeleton />
    </div>
  );
}
