import Link from "next/link";
import { requireUser } from "@/server/session";
import { getCsrfToken } from "@/server/csrf";
import { CsrfProvider } from "@/components/Csrf";
import { SideNav, BottomNav } from "@/components/NavLinks";
import ClientRuntime from "@/components/ClientRuntime";
import MainShell from "@/components/MainShell";
import Icon from "@/components/Icon";

export default async function AppLayout({ children }) {
  // Pages check again themselves (and send first-time users to change password).
  const user = await requireUser({ allowPasswordChange: true });
  const isAdmin = user.role === "admin";
  return (
    <CsrfProvider token={await getCsrfToken()} userId={user.id}>
      <div className="min-h-dvh md:pl-60">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-brand p-4 md:flex">
          <Link href="/dashboard" className="mb-6 flex items-center gap-2 px-2 text-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/icon-192.png" alt="" width="32" height="32" className="rounded-lg" />
            <span className="text-lg font-bold">KRA Tracker</span>
          </Link>
          <SideNav isAdmin={isAdmin} />
          <div className="mt-auto space-y-2 border-t border-white/15 pt-4">
            <a href="/api/export" className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-white/75 hover:bg-white/10 hover:text-white">
              <Icon name="download" /> Download Excel
            </a>
            <p className="truncate px-3 text-xs text-white/60">{user.name}</p>
          </div>
        </aside>
        <ClientRuntime />
        <MainShell>{children}</MainShell>
        <BottomNav isAdmin={isAdmin} />
      </div>
    </CsrfProvider>
  );
}
