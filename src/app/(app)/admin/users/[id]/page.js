import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { queryOne } from "@/server/db";
import { listPresets, loadUserKra } from "@/server/kra";
import { kraYearOf, todayIso } from "@/lib/forms";
import PageHeader from "@/components/PageHeader";
import Icon from "@/components/Icon";
import EditUserForm from "./EditUserForm";
import ResetPasswordForm from "./ResetPasswordForm";

export const metadata = { title: "Edit user" };

export default async function EditUser({ params }) {
  const me = await requireUser({ admin: true });
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const user = await queryOne("SELECT id, name, email, role, is_active, must_change_password FROM users WHERE id = ?", [Number(id)]);
  if (!user) notFound();
  const year = kraYearOf(todayIso());
  const [kra, presets] = await Promise.all([loadUserKra(user.id, year), listPresets()]);
  const isSelf = user.id === me.id;
  const oldYear = kra && kra.kraYear !== year ? kra.kraYear : null; // still on last year's KRA

  return (
    <>
      <PageHeader
        title={user.name}
        subtitle={user.email}
        back="/admin/users"
        actions={kra && <Link href={`/dashboard?user=${user.id}`} className="btn-secondary"><Icon name="chart" /> Dashboard</Link>}
      />
      <p className="-mt-3 mb-5 flex flex-wrap gap-1.5">
        <span className={`pill ${user.is_active ? "tone-ok" : "tone-muted"}`}>{user.is_active ? "Active" : "Disabled"}</span>
        <span className={`pill ${user.role === "admin" ? "tone-info" : "tone-muted"}`}>{user.role === "admin" ? "Admin" : "Staff"}</span>
        {user.must_change_password && <span className="pill tone-warn">Temporary password not changed yet</span>}
      </p>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <section className="card p-4 md:p-6 lg:col-span-2">
          <h2 className="mb-4 font-semibold">Details</h2>
          <EditUserForm user={user} isSelf={isSelf} hasKra={Boolean(kra)} ownKra={Boolean(kra?.personal)} presets={presets.map((t) => ({ id: t.id, name: t.name }))} />
        </section>

        <div className="space-y-5">
          <section className="card p-4 md:p-6">
            <h2 className="font-semibold">KRA {year}</h2>
            {kra ? (
              <p className="mt-1 text-sm text-gray-600">
                {kra.personal ? "Their own KRA" : <>Preset <b>{kra.name}</b></>} · {kra.points.length} KPI points in {kra.sections.length} KRAs
              </p>
            ) : null}
            {oldYear ? (
              <p className="mt-1 text-sm text-amber-800">From last year ({oldYear}). It stays in use until someone saves a KRA for {year}.</p>
            ) : !kra ? (
              <p className="mt-1 text-sm text-amber-800">Not set up yet. They&apos;ll be asked when they log in, or you can do it now.</p>
            ) : null}
            <div className="mt-3 grid gap-2">
              <Link href={kra ? `/my-kra?user=${user.id}&edit=1` : `/my-kra?user=${user.id}`} className={kra ? "btn-secondary w-full" : "btn-primary w-full"}>{kra ? "Edit their KRA" : "Set up their KRA"}</Link>
              {kra && <a href={`/api/export?user=${user.id}`} className="btn-secondary w-full"><Icon name="download" /> Download their Excel</a>}
            </div>
          </section>

          {!isSelf ? (
            <section className="card p-4 md:p-6">
              <h2 className="font-semibold">Forgot their password?</h2>
              <p className="mt-1 mb-3 text-sm text-gray-600">Makes a new temporary password and signs them out on every device.</p>
              <ResetPasswordForm id={user.id} />
            </section>
          ) : (
            <section className="card p-4 text-sm text-gray-600 md:p-6">
              This is you. Change your own password on the <Link href="/account" className="font-medium text-brand underline">Account</Link> page.
            </section>
          )}
        </div>
      </div>
    </>
  );
}
