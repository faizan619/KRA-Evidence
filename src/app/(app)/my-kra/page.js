import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { queryOne } from "@/server/db";
import { loadUserKra, listPresets, loadTemplate, toId } from "@/server/kra";
import { countByKind } from "@/server/entries";
import { kraYearOf, todayIso } from "@/lib/forms";
import PageHeader from "@/components/PageHeader";
import KraBuilder from "@/components/KraBuilder";
import KraView from "./KraView";
import { saveMyKra } from "./actions";

export const metadata = { title: "My KRA" };

const strip = (t) => ({
  name: t.name,
  description: t.description,
  sections: t.sections.map((s) => ({ id: s.id, name: s.name, weight: s.weight, points: s.points.map(({ id, text, lib_key, form_key, types, rule, target }) => ({ id, text, lib_key, form_key, types, rule, target })) })),
});

// My KRA: a plain view of the KRA; the builder opens only to set it up or on Edit.
export default async function MyKraPage({ searchParams }) {
  const me = await requireUser();
  const sp = await searchParams;
  let subject = me;
  const requested = sp.user ? toId(sp.user) : null;
  if (sp.user && !requested) notFound();
  if (requested && requested !== me.id) {
    if (me.role !== "admin") notFound();
    subject = await queryOne("SELECT id, name FROM users WHERE id = ?", [requested]);
    if (!subject) notFound();
  }
  const self = subject.id === me.id;
  const year = kraYearOf(todayIso());
  const kra = await loadUserKra(subject.id, year);
  const setup = !kra;
  const editing = setup || sp.edit === "1";
  const base = self ? "/my-kra" : `/my-kra?user=${subject.id}`;
  const editHref = self ? "/my-kra?edit=1" : `/my-kra?user=${subject.id}&edit=1`;
  const title = self ? "My KRA" : `${subject.name}'s KRA`;
  const oldYear = kra && kra.kraYear !== year ? kra.kraYear : null; // still on last year's KRA

  if (!editing) {
    return (
      <>
        <PageHeader
          title={title}
          subtitle={oldYear ? `Last year's KRA (${oldYear}), still in use in ${year}` : `KRA year ${year}`}
          back={self ? undefined : `/admin/users/${subject.id}`}
        />
        {sp.saved && <p role="status" className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">✓ Saved. {self ? "Your" : "Their"} forms, dashboard and Excel now follow this KRA.</p>}
        {oldYear && (
          <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            This KRA is from last year ({oldYear}). It still counts for {year}. If it changed, use Edit and save it for {year}.
          </p>
        )}
        <KraView kra={kra} editHref={editHref} self={self} />
      </>
    );
  }

  // Entries per form this year, so the builder can warn before a form with entries is removed.
  // Preset names are for admins only (they can name colleagues); staff paste or build their KRA.
  const [presetRows, entryCounts] = await Promise.all([me.role === "admin" ? listPresets() : [], kra ? countByKind(subject.id, year) : {}]);
  const presets = (await Promise.all(presetRows.map((p) => loadTemplate(p.id)))).filter(Boolean).map((t) => ({ id: t.id, ...strip(t) }));
  return (
    <>
      <PageHeader
        title={setup ? (self ? "Set up your KRA" : `Set up ${subject.name}'s KRA`) : `Edit ${self ? "my" : "their"} KRA`}
        subtitle={setup ? "Tell the app what the KRA contains. It takes a minute." : oldYear ? `Editing last year's KRA (${oldYear}). Saving makes it the KRA for ${year}; ${oldYear} keeps its own.` : "Tap a point to change it, then save."}
        back={setup ? (self ? undefined : `/admin/users/${subject.id}`) : base}
        actions={!setup && <Link href={base} className="btn-secondary">Cancel</Link>}
      />
      <KraBuilder
        initial={kra ? { ...strip(kra), name: "", description: "" } : { name: "", description: "", sections: [] }}
        presets={presets}
        action={saveMyKra}
        hidden={{ user_id: subject.id, setup: setup && self ? "1" : "0" }}
        mode="personal"
        self={self}
        entryCounts={entryCounts}
      />
    </>
  );
}
