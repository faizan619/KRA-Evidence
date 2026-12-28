import { redirect } from "next/navigation";
import { getCurrentUser, safeNextPath } from "@/server/session";
import { getCsrfToken } from "@/server/csrf";
import LoginForm from "./LoginForm";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }) {
  const raw = (await searchParams)?.next;
  const next = safeNextPath(typeof raw === "string" ? raw : "");
  if (await getCurrentUser()) redirect(next ?? "/dashboard");
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-brand to-brand-600 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/icon-192.png" alt="" width="64" height="64" className="mb-3 rounded-2xl shadow-lg" />
          <h1 className="text-2xl font-bold">KRA Tracker</h1>
          <p className="text-sm text-white/75">Log your work. Keep the proof.</p>
        </div>
        <div className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Log in</h2>
          {next && (
            <p role="status" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              You were logged out (or not logged in yet). Log in to go back to the page you opened.
            </p>
          )}
          <LoginForm csrf={await getCsrfToken()} next={next ?? ""} />
        </div>
        <div className="mt-4 space-y-1 text-center text-xs text-white/70">
          <p>First time? Use the temporary password your admin sent you.</p>
          <p>Forgot your password, or no account yet? Ask your admin.</p>
        </div>
      </div>
    </main>
  );
}
