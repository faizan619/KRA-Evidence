// Grey placeholder shapes shown while a page loads (used by the loading.js
// files). Pure markup: no data, no state, so it shows instantly.

export function Bar({ className = "" }) {
  return <div className={`animate-pulse rounded-md bg-gray-200/80 ${className}`} />;
}

// Title + subtitle, like PageHeader.
export function HeaderSkeleton({ action = false }) {
  return (
    <div className="mb-5 flex items-start justify-between gap-3">
      <div className="space-y-2">
        <Bar className="h-7 w-48 md:h-8 md:w-64" />
        <Bar className="h-4 w-36" />
      </div>
      {action && <Bar className="h-10 w-28 rounded-xl" />}
    </div>
  );
}

// A card with a heading and a few lines.
export function CardSkeleton({ lines = 3, className = "" }) {
  return (
    <div className={`card p-4 ${className}`}>
      <Bar className="mb-4 h-5 w-40" />
      <div className="space-y-3">
        {Array.from({ length: lines }, (_, i) => (
          <Bar key={i} className={`h-4 ${i % 3 === 2 ? "w-2/3" : "w-full"}`} />
        ))}
      </div>
    </div>
  );
}

// Screen-reader text so the wait is announced, not silent.
export function LoadingLabel() {
  return (
    <p role="status" className="sr-only">
      Loading…
    </p>
  );
}

// An entry form: labels and inputs, then the Save button.
export function FormSkeleton() {
  return (
    <div aria-busy="true" className="mx-auto max-w-2xl">
      <LoadingLabel />
      <HeaderSkeleton />
      <div className="card space-y-5 p-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="space-y-2">
            <Bar className="h-4 w-28" />
            <Bar className={`rounded-xl ${i === 2 ? "h-24" : "h-11"} w-full`} />
          </div>
        ))}
        <div className="flex gap-3 pt-2">
          <Bar className="h-11 w-32 rounded-xl" />
          <Bar className="h-11 w-24 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
