import Link from "next/link";
import { requireUser } from "@/server/session";
import { query } from "@/server/db";
import { listPresets } from "@/server/kra";
import PageHeader from "@/components/PageHeader";
import Icon from "@/components/Icon";

export const metadata = { title: "KRA presets" };

export default async function PresetsPage() {
  await requireUser({ admin: true });
  const presets = await listPresets();
  const ids = presets.map((p) => p.id);
  // Section names and weights, to show what each preset contains.
  const sections = ids.length
    ? await query("SELECT template_id, name, weight FROM template_sections WHERE template_id IN (?) ORDER BY position, id", [ids])
    : [];
  const sectionsOf = (id) => sections.filter((s) => s.template_id === id);

  return (
    <>
      <PageHeader
        title="KRA presets"
        subtitle="Ready-made KRAs that save people typing."
        actions={<Link href="/admin/templates/new" className="btn-primary"><Icon name="plus" /> New preset</Link>}
      />

      <section className="mb-5 grid gap-3 rounded-lg bg-blue-50 p-4 text-sm text-blue-900 sm:grid-cols-3">
        <p><b>1. Make a preset</b><br />Paste a KRA from Excel, or pick the points.</p>
        <p><b>2. People start from it</b><br />They pick it under My KRA, or you choose it when adding them.</p>
        <p><b>3. Edit any time</b><br />Everyone on the preset sees the change straight away.</p>
      </section>

      {presets.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="font-semibold text-gray-900">No presets yet</p>
          <p className="mt-1 text-sm text-gray-500">People can still build their own KRA under My KRA.</p>
          <Link href="/admin/templates/new" className="btn-primary mt-4"><Icon name="plus" /> Make the first preset</Link>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {presets.map((t) => {
            const secs = sectionsOf(t.id);
            const users = Number(t.user_count);
            return (
              <Link key={t.id} href={`/admin/templates/${t.id}`} className="card group flex flex-col p-4 transition hover:border-gray-300">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-gray-900">{t.name}</p>
                  <span className="shrink-0 text-xs font-medium text-gray-400 group-hover:text-brand">Edit ›</span>
                </div>
                {t.description && <p className="mt-1 line-clamp-2 text-sm text-gray-600">{t.description}</p>}
                {secs.length > 0 && (
                  <ul className="mt-3 space-y-1 text-xs text-gray-600">
                    {secs.slice(0, 5).map((s, i) => (
                      <li key={i} className="flex justify-between gap-3">
                        <span className="truncate">{s.name}</span>
                        <span className="shrink-0 text-gray-400">{s.weight}</span>
                      </li>
                    ))}
                    {secs.length > 5 && <li className="text-gray-400">+{secs.length - 5} more</li>}
                  </ul>
                )}
                <p className="mt-auto flex flex-wrap gap-1.5 pt-3 text-xs">
                  <span className="pill tone-info">{secs.length} KRAs · {Number(t.point_count)} points</span>
                  <span className={`pill ${users ? "tone-ok" : "tone-muted"}`}>{users ? `Used by ${users} ${users === 1 ? "person" : "people"}` : "Not used yet"}</span>
                </p>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
