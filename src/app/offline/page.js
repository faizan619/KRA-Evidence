export const metadata = { title: "Offline" };

// Shown by the service worker when a page isn't cached and there's no network.
export default function Offline() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="text-4xl">📡</div>
      <h1 className="text-xl font-semibold">You&apos;re offline</h1>
      <p className="text-sm text-gray-600">
        Pages you opened before still work. Entries you save now are kept on this phone and sent when you&apos;re back online.
      </p>
      <a href="/dashboard" className="btn-primary mt-2">Try again</a>
    </main>
  );
}
