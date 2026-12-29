import Link from "next/link";
import { requireUser } from "@/server/session";
import { query } from "@/server/db";
import { listPresets } from "@/server/kra";
import { kraYearOf, todayIso } from "@/lib/forms";
import PageHeader from "@/components/PageHeader";
import Icon from "@/components/Icon";
import CreateUserForm from "./CreateUserForm";

export const metadata = { title: "Users" };

const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => Array.from(w)[0].toUpperCase()).join("");

function UserRow({ u, me, year }) {
  const fromLastYear = u.kra_year && u.kra_year !== year ? ` · from last year (${u.kra_year})` : "";
  const kra = u.template
    ? { tone: fromLastYear ? "tone-warn" : "tone-muted", text: `${u.owner_user_id ? "Own KRA" : u.template}${fromLastYear}` }
    : { tone: "tone-warn", text: "KRA not set up" };
  return (
    <li>
      <Link href={`/admin/users/${u.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${u.is_active ? "bg-brand-50 text-brand" : "bg-gray-100 text-gray-400"}`}>{initials(u.name)}</span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-medium ${u.is_active ? "text-gray-900" : "text-gray-500"}`}>
            {u.name}{u.id === me && <span className="font-normal text-gray-400"> (you)</span>}
          </span>
          <span className="block truncate text-xs text-gray-500">{u.email}</span>
          <span className="mt-1 flex flex-wrap gap-1">
            <span className={`pill ${kra.tone} max-w-64 truncate`} title={kra.text}>{kra.text}</span>
            {u.role === "admin" && <span className="pill tone-info">Admin</span>}
            {u.must_change_password && u.is_active && <span className="pill tone-warn">Temporary password not changed yet</span>}
          </span>
        </span>
        <Icon name="chevron" className="h-4 w-4 shrink-0 text-gray-300" />
      </Link>
    </li>
  );
}

export default async function UsersPage({ searchParams }) {
  const me = await requireUser({ admin: true });
  const sp = await searchParams;
  const q = typeof sp?.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const year = kraYearOf(todayIso());
  // This year's KRA, or (like loadUserKra) their latest one when this year has none yet.
  const [people, kras, presets] = await Promise.all([
    query("SELECT id, name, email, role, is_active, must_change_password FROM users ORDER BY name"),
    query("SELECT k.user_id, k.kra_year, t.name AS template, t.owner_user_id FROM user_kra k JOIN templates t ON t.id = k.template_id ORDER BY k.kra_year DESC"),
    listPresets(),
  ]);
  const kraOf = new Map();
  for (const k of kras) {
    const seen = kraOf.get(k.user_id);
    if (!seen || (k.kra_year === year && seen.kra_year !== year)) kraOf.set(k.user_id, k); // latest first, this year wins
  }
  const allUsers = people.map((u) => ({ ...u, ...kraOf.get(u.id) }));
  const needle = q.toLowerCase();
  const users = needle ? allUsers.filter((u) => u.name.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle)) : allUsers;
  const active = users.filter((u) => u.is_active);
  const disabled = users.filter((u) => !u.is_active);
  const activeTotal = allUsers.filter((u) => u.is_active).length;

  return (
    <>
      <PageHeader title="Users" subtitle={`${activeTotal} active ${activeTotal === 1 ? "person" : "people"}. Tap someone to edit, reset their password or set up their KRA.`} />
      <div className="grid items-start gap-5 lg:grid-cols-3">
        {/* Add a person: first on phones, on the side on desktop */}
        <details open={allUsers.length <= 1} className="card group overflow-hidden lg:order-last" >
          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand text-white"><Icon name="plus" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-gray-900">Add a person</span>
              <span className="block text-xs text-gray-500">They get a temporary password to log in with</span>
            </span>
            <Icon name="chevron" className="h-4 w-4 text-gray-300 transition group-open:rotate-90" />
          </summary>
          <div className="border-t border-gray-100 p-4">
            <CreateUserForm presets={presets.map((t) => ({ id: t.id, name: t.name }))} />
          </div>
        </details>

        <div className="space-y-5 lg:col-span-2">
          <form method="get" action="/admin/users" role="search" className="flex gap-2">
            <label htmlFor="user-search" className="sr-only">Search people</label>
            <input id="user-search" name="q" type="search" defaultValue={q} maxLength={100} placeholder="Search by name or email" className="field min-w-0 flex-1" />
            <button className="btn-secondary shrink-0">Search</button>
            {q && <Link href="/admin/users" className="btn-secondary shrink-0">Clear</Link>}
          </form>
          {q && <p role="status" className="-mt-3 text-sm text-gray-500">{users.length === 0 ? `No one matches "${q}".` : `${users.length} ${users.length === 1 ? "person matches" : "people match"} "${q}".`}</p>}
          <section className="card overflow-hidden">
            <h2 className="border-b border-gray-100 px-4 py-2.5 text-xs font-semibold tracking-wide text-gray-500 uppercase">Active · {active.length}</h2>
            <ul className="divide-y divide-gray-100">{active.map((u) => <UserRow key={u.id} u={u} me={me.id} year={year} />)}</ul>
          </section>
          {disabled.length > 0 && (
            <details className="card group overflow-hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-xs font-semibold tracking-wide text-gray-500 uppercase">
                Disabled · {disabled.length}
                <Icon name="chevron" className="h-4 w-4 text-gray-300 transition group-open:rotate-90" />
              </summary>
              <ul className="divide-y divide-gray-100 border-t border-gray-100">{disabled.map((u) => <UserRow key={u.id} u={u} me={me.id} year={year} />)}</ul>
            </details>
          )}
        </div>
      </div>
    </>
  );
}
