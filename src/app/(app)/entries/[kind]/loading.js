import { Bar, LoadingLabel } from "@/components/Skeleton";

// Sheet placeholder: the tab strip, toolbar and an Excel-like grid.
export default function Loading() {
  const cols = 7;
  return (
    <div aria-busy="true">
      <LoadingLabel />
      <div className="mb-3 flex items-center justify-between gap-3">
        <Bar className="h-7 w-40" />
        <div className="flex gap-2">
          <Bar className="h-9 w-24 rounded-md" />
          <Bar className="h-9 w-24 rounded-md" />
        </div>
      </div>
      <div className="mb-2 flex gap-1 overflow-hidden">
        {Array.from({ length: 6 }, (_, i) => (
          <Bar key={i} className={`h-9 shrink-0 rounded-b-none ${i === 0 ? "w-32 bg-gray-300/80" : "w-28"}`} />
        ))}
      </div>
      <div className="mb-2 flex gap-2">
        <Bar className="h-9 w-56 rounded-md" />
        <Bar className="h-9 w-36 rounded-md" />
      </div>
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <div className="grid border-b border-gray-200 bg-[#1f3864]/10" style={{ gridTemplateColumns: `48px repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols + 1 }, (_, i) => (
            <div key={i} className="border-r border-gray-200 p-2.5">
              <Bar className="h-3.5 w-3/4 bg-gray-300/80" />
            </div>
          ))}
        </div>
        {Array.from({ length: 10 }, (_, r) => (
          <div key={r} className="grid border-b border-gray-100" style={{ gridTemplateColumns: `48px repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols + 1 }, (_, c) => (
              <div key={c} className="border-r border-gray-100 p-2.5">
                <Bar className={`h-3.5 ${c === 0 ? "w-5" : (r + c) % 3 === 0 ? "w-1/2" : "w-5/6"}`} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
