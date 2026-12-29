import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { loadTemplate } from "@/server/kra";
import { query } from "@/server/db";
import { duplicateTemplate, deleteTemplate } from "../../actions";
import PageHeader from "@/components/PageHeader";
import { CsrfField } from "@/components/Csrf";
import ConfirmButton from "@/components/ConfirmButton";
import PresetEditor from "../PresetEditor";

export const metadata = { title: "Edit preset" };

export default async function EditPreset({ params, searchParams }) {
  await requireUser({ admin: true });
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const t = await loadTemplate(Number(id));
  if (!t || t.owner_user_id) notFound();
  const sp = await searchParams;
  const users = await query(
    "SELECT u.id, u.name FROM user_kra k JOIN users u ON u.id = k.user_id WHERE k.template_id = ? GROUP BY u.id, u.name ORDER BY u.name",
    [t.id]
  );
  const initial = {
    name: t.name,
    description: t.description,
    sections: t.sections.map((s) => ({ id: s.id, name: s.name, weight: s.weight, points: s.points.map(({ id: pid, text, lib_key, form_key, types, rule, target }) => ({ id: pid, text, lib_key, form_key, types, rule, target })) })),
  };
  return (
    <>
      <PageHeader
        title={t.name}
        subtitle={users.length ? `Used by ${users.map((u) => u.name).join(", ")}. Changes apply to them straight away.` : "Not used by anyone yet."}
        back="/admin/templates"
        actions={
          <>
            <form action={duplicateTemplate}><CsrfField /><input type="hidden" name="id" value={t.id} /><button className="btn-secondary" title="Make an editable copy">Duplicate</button></form>
            {users.length === 0 ? (
              <form action={deleteTemplate}><CsrfField /><input type="hidden" name="id" value={t.id} /><ConfirmButton message={`Delete the preset "${t.name}"? This can't be undone.`} className="btn-danger">Delete</ConfirmButton></form>
            ) : (
              <button type="button" disabled className="btn-danger" title="Move the people using it to another KRA first">Delete</button>
            )}
          </>
        }
      />
      {sp?.inuse && <p className="mb-4 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">Someone is using this preset, so it can&apos;t be deleted. Move them to another KRA first (Users, then their name).</p>}
      {sp?.saved && <p className="mb-4 rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-800">✓ Preset created. People can now pick it under My KRA.</p>}
      {/* Remounts after a save that created new rows, so the editor gets their ids. */}
      <PresetEditor key={t.sections.map((x) => `${x.id}:${x.points.map((p) => p.id).join(".")}`).join("|")} initial={initial} id={t.id} />
    </>
  );
}
