import {
  ButtonRowSkeleton,
  PageHeaderSkeleton,
  TableSkeleton,
} from "@/components/dashboard/skeletons/page-skeletons";

export default function Loading() {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton />
      <ButtonRowSkeleton count={3} />
      <TableSkeleton rows={10} />
    </div>
  );
}
