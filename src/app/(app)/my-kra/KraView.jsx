import Link from "next/link";
import { FORMS, allowedForms } from "@/lib/forms";
import { evidenceText } from "@/lib/coverage";
import Icon from "@/components/Icon";

// Read-only view of a KRA: what it contains and how each point is proved.
export default function KraView({ kra, editHref, self }) {
  const total = kra.sections.reduce((a, s) => a + (Number(s.weight) || 0), 0);
  const forms = allowedForms(kra.points);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1fr_300px]">
      <div className="space-y-3">
        {kra.sections.map((s, si) => (
          <section key={s.id} className="card overflow-hidden">
            <div className="flex items-center gap-3 border-b border-gray-100 bg-gray-50 px-4 py-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand text-xs font-bold text-white">{si + 1}</span>
              <h2 className="min-w-0 flex-1 font-semibold text-gray-900">{s.name}</h2>
              <span className="pill tone-info shrink-0">Weight {s.weight}</span>
            </div>
            <ol className="divide-y divide-gray-100">
              {s.points.map((p, pi) => {
                const color = p.rule === "accepted" ? "#9ca3af" : FORMS[p.form_key]?.color ?? "#d97706";
                return (
                  <li key={p.id} className="flex gap-3 px-4 py-3">
                    <span className="pt-0.5 text-sm font-semibold text-gray-400">{pi + 1}.</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-gray-800">{p.text}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                        <span className="h-2 w-2 rounded-full" style={{ background: color }} />
                        {evidenceText(p)}
                        {p.rule === "count" && p.target != null && <span className="pill tone-info">Target {p.target}/year</span>}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>

      <aside className="card space-y-4 p-4 lg:sticky lg:top-6">
        <div>
          <p className="text-xs font-semibold tracking-wide text-gray-500 uppercase">{self ? "Your KRA" : "Their KRA"}</p>
          <p className="mt-1 text-sm text-gray-800">{kra.sections.length} KRAs · {kra.points.length} KPI points</p>
          <p className={`text-sm ${total === 100 ? "text-emerald-700" : "text-amber-700"}`}>Total weight {total}{total !== 100 && " (usually 100)"}</p>
        </div>
        {forms.length > 0 && (
          <div>
            <p className="text-xs font-semibold tracking-wide text-gray-500 uppercase">{self ? "You log in" : "They log in"}</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {forms.map((f) => (
                <li key={f} className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-700">
                  <span className="h-2 w-2 rounded-full" style={{ background: FORMS[f].color }} />{FORMS[f].label}
                </li>
              ))}
            </ul>
          </div>
        )}
        <Link href={editHref} className="btn-primary w-full py-3">Edit {self ? "my" : "their"} KRA</Link>
        {self && (
          <Link href="/dashboard" className="btn-secondary w-full"><Icon name="chart" /> See my progress</Link>
        )}
        <p className="text-xs text-gray-500">Changing the KRA never deletes entries; the dashboard just re-checks them.</p>
      </aside>
    </div>
  );
}
