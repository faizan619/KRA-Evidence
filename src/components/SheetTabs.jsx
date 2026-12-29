import Link from "next/link";
import { FORMS } from "@/lib/forms";

// Chrome-style tabs across the top of the workbook: Summary first, then one
// tab per form (the same tabs as the downloaded Excel file). `extra` are forms
// no longer in the KRA that still have rows this year; they get a muted tab.
export default function SheetTabs({ forms, extra = [], active, counts }) {
  const tab = (key, off = false) => ({ key, label: FORMS[key].label, color: FORMS[key].color, count: counts[key] ?? 0, off });
  const tabs = [{ key: "summary", label: "Summary", color: "#1f3864" }, ...forms.map((key) => tab(key)), ...extra.map((key) => tab(key, true))];
  return (
    <nav className="no-scrollbar flex items-end gap-0.5 overflow-x-auto px-1 pt-1" aria-label="Sheets">
      {tabs.map((t) => {
        const on = t.key === active;
        return (
          <Link
            key={t.key}
            href={`/entries/${t.key}`}
            aria-current={on ? "page" : undefined}
            title={t.off ? "Not in your KRA any more: old rows only" : undefined}
            className={`relative flex shrink-0 items-center gap-2 rounded-t-md px-4 py-2 text-sm whitespace-nowrap transition ${
              on ? "z-10 -mb-px border border-b-white border-gray-200 bg-white font-semibold text-gray-900" : "text-gray-600 hover:bg-white/60 hover:text-gray-900"
            } ${t.off && !on ? "italic opacity-70" : ""}`}
          >
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: t.color }} />
            {t.label}
            {t.off && <span className="text-[11px] font-normal text-gray-500">(not in KRA)</span>}
            {t.count !== undefined && <span className={`rounded-full px-1.5 text-[11px] ${on ? "bg-gray-100 text-gray-600" : "bg-gray-200/70 text-gray-500"}`}>{t.count}</span>}
            {on && <span className="absolute inset-x-3 top-0 h-0.5 rounded-full" style={{ background: t.color }} />}
          </Link>
        );
      })}
    </nav>
  );
}
