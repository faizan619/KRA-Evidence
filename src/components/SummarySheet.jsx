import Link from "next/link";
import { FORMS, formatDate } from "@/lib/forms";

const FILL = { ok: "bg-[#e2f0d9]", warn: "bg-[#fff2cc]", bad: "bg-[#f8d7da]", muted: "bg-[#f2f2f2]" };
const HEAD = ["KRA", "Weight", "KPI point", "Recorded in", "Entries", "With proof", "Status"];
const WIDTH = [220, 64, 420, 130, 64, 76, 170];

// The Summary tab of the KRA Excel sheet, on screen: one row per KPI point,
// KRA and weight cells merged down their points, status cell coloured.
// "With proof" counts entries that don't miss proof (gaps.js missesProof).
export default function SummarySheet({ cov, kra, year, name, today }) {
  return (
    <div className="overflow-auto bg-white">
      <div className="px-4 pt-4 pb-3">
        <p className="text-lg font-bold text-[#1f3864]">KRA {year} – {name}</p>
        <p className="text-xs text-gray-600">{kra.personal ? "Own KRA" : `Preset: ${kra.name}`}</p>
        <p className="text-xs text-gray-600">KPI points covered: <b>{cov.done} of {cov.total}</b> · as of {formatDate(today, { year: true })}</p>
      </div>
      <table className="border-separate border-spacing-0 text-xs text-gray-900">
        <thead>
          <tr>
            {HEAD.map((h, i) => (
              <th key={h} style={{ minWidth: WIDTH[i], width: WIDTH[i] }} className="sticky top-0 z-10 border-r border-b border-[#d9d9d9] bg-[#1f3864] px-2 py-2 text-center font-bold text-white">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cov.sections.length === 0 && (
            <tr>
              <td colSpan={HEAD.length} className="border-b border-[#d9d9d9] px-2 py-3 text-gray-500">
                This KRA has no sections yet. <Link href="/my-kra" className="text-[#0563c1] underline">Set up your KRA</Link>
              </td>
            </tr>
          )}
          {cov.sections.map((section, s) =>
            section.points.length === 0 ? (
              <tr key={`empty-${s}`}>
                <td className="border-r border-b border-[#d9d9d9] px-2 py-1.5 align-top font-bold">{section.name}</td>
                <td className="border-r border-b border-[#d9d9d9] px-2 py-1.5 text-center align-top">{section.weight}</td>
                <td colSpan={HEAD.length - 2} className="border-r border-b border-[#d9d9d9] px-2 py-1.5 align-top text-gray-500">(no KPI points)</td>
              </tr>
            ) : section.points.map((p, i) => (
              <tr key={p.id}>
                {i === 0 && (
                  <>
                    <td rowSpan={section.points.length} className="border-r border-b border-[#d9d9d9] px-2 py-1.5 align-top font-bold">{section.name}</td>
                    <td rowSpan={section.points.length} className="border-r border-b border-[#d9d9d9] px-2 py-1.5 text-center align-top">{section.weight}</td>
                  </>
                )}
                <td className="border-r border-b border-[#d9d9d9] px-2 py-1.5 align-top">{p.text}</td>
                <td className="border-r border-b border-[#d9d9d9] px-2 py-1.5 align-top">
                  {p.form_key ? <Link href={`/entries/${p.form_key}`} className="text-[#0563c1] underline">{FORMS[p.form_key].label}</Link> : "—"}
                </td>
                <td className="border-r border-b border-[#d9d9d9] px-2 py-1.5 text-center align-top">{p.rule === "accepted" ? "" : p.status.count}</td>
                <td className="border-r border-b border-[#d9d9d9] px-2 py-1.5 text-center align-top">{p.rule === "count" ? p.status.withProof : ""}</td>
                <td className={`border-r border-b border-[#d9d9d9] px-2 py-1.5 align-top font-medium ${FILL[p.status.tone]}`}>{p.status.label}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      <div className="h-4" />
    </div>
  );
}
