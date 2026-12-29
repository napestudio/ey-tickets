import {
  PageHeaderSkeleton,
  TableSkeleton,
} from "@/components/dashboard/skeletons/page-skeletons";

export default function Loading() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeaderSkeleton />
      <TableSkeleton rows={6} />
    </div>
  );
}
