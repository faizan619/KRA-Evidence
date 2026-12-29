import { CardSkeleton, HeaderSkeleton, LoadingLabel } from "@/components/Skeleton";

// Shown at once when moving to any page inside the app, while it loads.
// The side menu stays, so only the page area shows placeholders.
export default function Loading() {
  return (
    <div aria-busy="true">
      <LoadingLabel />
      <HeaderSkeleton />
      <div className="grid gap-4 md:grid-cols-2">
        <CardSkeleton lines={4} />
        <CardSkeleton lines={4} />
      </div>
      <CardSkeleton lines={5} className="mt-4" />
    </div>
  );
}
