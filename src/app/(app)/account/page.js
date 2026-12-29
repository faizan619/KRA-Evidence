import Link from "next/link";
import { requireUser, countOtherSessions } from "@/server/session";
import { loadUserKra } from "@/server/kra";
import { kraYearOf, todayIso } from "@/lib/forms";
import { logout } from "@/app/login/actions";
import PageHeader from "@/components/PageHeader";
import InstallButton from "@/components/InstallButton";
import { CsrfField } from "@/components/Csrf";
import Icon from "@/components/Icon";
import PasswordForm from "./PasswordForm";
import LogoutButton from "./LogoutButton";
import { signOutOtherDevices } from "./actions";

export const metadata = { title: "Account" };

const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

function Row({ href, icon, title, hint, download = false }) {
  const body = (
    <>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand"><Icon name={icon} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-gray-900">{title}</span>
        {hint && <span className="block text-xs text-gray-500">{hint}</span>}
      </span>
      <Icon name="chevron" className="h-4 w-4 text-gray-300" />
    </>
  );
  const cls = "flex items-center gap-3 px-4 py-3 hover:bg-gray-50";
  return <li>{download ? <a href={href} className={cls}>{body}</a> : <Link href={href} className={cls}>{body}</Link>}</li>;
}

export default async function AccountPage({ searchParams }) {
  const user = await requireUser({ allowPasswordChange: true });
  // Only a user who still has the temporary password sees the first-time steps.
  const first = Boolean(user.must_change_password);
  const signedOut = (await searchParams)?.signedout;
  const year = kraYearOf(todayIso());
  const [kra, otherDevices] = await Promise.all([first ? null : loadUserKra(user.id, year), countOtherSessions(user.id)]);
  const isAdmin = user.role === "admin";

  return (
    <>
      <PageHeader title="Account" />

      <section className="card mb-4 flex items-center gap-4 p-4 md:p-6">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand text-lg font-bold text-white">{initials(user.name)}</span>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold text-gray-900">{user.name}</p>
          <p className="truncate text-sm text-gray-500">{user.email}</p>
          <p className="mt-1 flex gap-1.5">
            <span className={`pill ${isAdmin ? "tone-info" : "tone-muted"}`}>{isAdmin ? "Admin" : "Staff"}</span>
            {kra && <span className="pill tone-muted">KRA {year}</span>}
          </p>
        </div>
      </section>

      {first && (
        <section className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Welcome! Two quick steps to get started:</p>
          <ol className="mt-2 space-y-1">
            <li><b>1.</b> Choose your own password below.</li>
            <li className="text-amber-800/80"><b>2.</b> Check your KRA. You&apos;ll see your dashboard next, and it shows you what to do.</li>
          </ol>
        </section>
      )}

      {typeof signedOut === "string" && (
        signedOut === "expired" ? (
          <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">This page was out of date, so nothing changed. Please try again.</p>
        ) : (
          <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {Number(signedOut) > 0 ? `Signed out of ${Number(signedOut) === 1 ? "1 other device" : `${Number(signedOut)} other devices`}.` : "No other devices were logged in."} This device stays logged in.
          </p>
        )
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <details open={first} className="card group h-fit overflow-hidden">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand"><Icon name="key" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-gray-900">{first ? "Set your password" : "Change password"}</span>
              <span className="block text-xs text-gray-500">Other devices are signed out when you change it</span>
            </span>
            <Icon name="chevron" className="h-4 w-4 text-gray-300 transition group-open:rotate-90" />
          </summary>
          <div className="border-t border-gray-100 p-4">
            <PasswordForm email={user.email} first={first} />
          </div>
        </details>

        <div className="space-y-4">
          {!first && (
            <section className="card overflow-hidden">
              <ul className="divide-y divide-gray-100">
                <Row href="/my-kra" icon="layers" title="My KRA" hint={kra ? `${kra.points.length} KPI points in ${kra.sections.length} KRAs` : "Not set up yet"} />
                <Row href="/api/export" icon="download" title="Download my Excel" hint="Summary plus one tab per form, for your TL" download />
                <Row href="/import" icon="upload" title="Import from Excel" hint="Bring in rows from your old KRA sheet" />
                <Row href="/calendar" icon="calendar" title="Calendar" hint="Everything you logged, month by month" />
              </ul>
              <div className="border-t border-gray-100 p-3 empty:hidden">
                <InstallButton />
              </div>
            </section>
          )}

          {isAdmin && !first && (
            <section className="card overflow-hidden">
              <p className="px-4 pt-3 text-xs font-semibold tracking-wide text-gray-500 uppercase">Admin</p>
              <ul className="divide-y divide-gray-100">
                <Row href="/admin/overview" icon="chart" title="Team overview" hint="Who has covered which KPI points" />
                <Row href="/admin/users" icon="users" title="Users" hint="Add people, reset passwords" />
                <Row href="/admin/templates" icon="layers" title="KRA presets" hint="Ready-made KRAs people can start from" />
              </ul>
            </section>
          )}

          <form action={signOutOtherDevices} className="card flex flex-wrap items-center gap-3 p-4">
            <CsrfField />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-gray-900">Other devices</span>
              <span className="block text-xs text-gray-500">
                {otherDevices > 0
                  ? `Also logged in on ${otherDevices === 1 ? "1 other phone or browser" : `${otherDevices} other phones or browsers`}.`
                  : "Not logged in anywhere else."}
              </span>
            </span>
            <button type="submit" className="btn-secondary" disabled={otherDevices === 0}>Sign out other devices</button>
          </form>

          <form action={logout} className="card p-3">
            <CsrfField />
            <LogoutButton />
          </form>
        </div>
      </div>
    </>
  );
}
