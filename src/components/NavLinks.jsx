"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "./Icon";

const isActive = (pathname, href) => (href === "/dashboard" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

export function SideNav({ isAdmin }) {
  const pathname = usePathname();
  const items = [
    { href: "/dashboard", label: "Dashboard", icon: "home" },
    { href: "/entries", label: "Entries", icon: "list" },
    { href: "/calendar", label: "Calendar", icon: "calendar" },
    { href: "/add", label: "Add entry", icon: "plus" },
    { href: "/my-kra", label: "My KRA", icon: "layers" },
    { href: "/account", label: "Account", icon: "user" },
  ];
  const admin = [
    { href: "/admin/overview", label: "Team overview", icon: "chart" },
    { href: "/admin/users", label: "Users", icon: "users" },
    { href: "/admin/templates", label: "KRA presets", icon: "layers" },
  ];
  const link = (item) => (
    <Link key={item.href} href={item.href} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${isActive(pathname, item.href) ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/10 hover:text-white"}`}>
      <Icon name={item.icon} /> {item.label}
    </Link>
  );
  return (
    <nav className="space-y-1">
      {items.map(link)}
      {isAdmin && (
        <>
          <p className="px-3 pt-5 pb-1 text-xs font-semibold tracking-wide text-white/50 uppercase">Admin</p>
          {admin.map(link)}
        </>
      )}
    </nav>
  );
}

export function BottomNav({ isAdmin }) {
  const pathname = usePathname();
  const items = [
    { href: "/dashboard", label: "Home", icon: "home" },
    { href: "/entries", label: "Entries", icon: "list" },
    { href: "/add", label: "Add", icon: "plus", primary: true },
    isAdmin ? { href: "/admin/overview", label: "Admin", icon: "shield", match: "/admin" } : { href: "/api/export", label: "Excel", icon: "download", download: true },
    { href: "/account", label: "Account", icon: "user" },
  ];
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white/95 backdrop-blur md:hidden">
      <ul className="grid grid-cols-5">
        {items.map((item) => {
          const active = isActive(pathname, item.match ?? item.href);
          if (item.primary) {
            return (
              <li key={item.href} className="flex justify-center">
                <Link href={item.href} aria-label="Add entry" className="-mt-5 flex h-14 w-14 items-center justify-center rounded-full bg-brand text-white shadow-lg shadow-brand/30 active:scale-95">
                  <Icon name="plus" className="h-7 w-7" strokeWidth={2.5} />
                </Link>
              </li>
            );
          }
          const cls = `flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? "text-brand" : "text-gray-500"}`;
          return (
            <li key={item.href}>
              {item.download ? (
                <a href={item.href} className={cls}><Icon name={item.icon} />{item.label}</a>
              ) : (
                <Link href={item.href} className={cls}><Icon name={item.icon} />{item.label}</Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
