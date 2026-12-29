import { Bar, CardSkeleton, HeaderSkeleton, LoadingLabel } from "@/components/Skeleton";

// Dashboard placeholder: greeting, progress card, the "Missing for your TL"
// card, stats, and the to-do list.
export default function Loading() {
  return (
    <div aria-busy="true">
      <LoadingLabel />
      <HeaderSkeleton action />
      <div className="card mb-4 p-4">
        <div className="flex items-center gap-4">
          <Bar className="h-16 w-16 rounded-full" />
          <div className="flex-1 space-y-2">
            <Bar className="h-5 w-40" />
            <Bar className="h-3 w-full" />
          </div>
        </div>
      </div>
      <div className="card mb-4 overflow-hidden">
        <Bar className="h-12 w-full rounded-none bg-red-100" />
        <div className="space-y-3 p-4">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex items-center justify-between gap-3">
              <div className="flex-1 space-y-2">
                <Bar className="h-4 w-1/2" />
                <Bar className="h-3 w-1/3" />
              </div>
              <Bar className="h-8 w-20 rounded-xl" />
            </div>
          ))}
        </div>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="card space-y-2 p-4">
            <Bar className="h-3 w-20" />
            <Bar className="h-7 w-12" />
          </div>
        ))}
      </div>
      <CardSkeleton lines={4} />
    </div>
  );
}
