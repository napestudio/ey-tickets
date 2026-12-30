import {
  ButtonRowSkeleton,
  CardGridSkeleton,
  PageHeaderSkeleton,
} from "@/components/dashboard/skeletons/page-skeletons";

// Event hub, and fallback for its subroutes without their own loading.tsx.
export default function Loading() {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton />
      <ButtonRowSkeleton />
      <CardGridSkeleton count={9} className="h-24" />
    </div>
  );
}
