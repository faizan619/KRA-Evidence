import Link from "next/link";
import { notFound } from "next/navigation";
import { pageContext } from "@/server/context";
import { query } from "@/server/db";
import { countByKind, listEntries } from "@/server/entries";
import { coverage } from "@/lib/coverage";
import { FORMS, FORM_KEYS, allowedForms, allowedTypes, isFormKey, todayIso } from "@/lib/forms";
import PageHeader from "@/components/PageHeader";
import SheetTabs from "@/components/SheetTabs";
import SheetGrid from "@/components/SheetGrid";
import SummarySheet from "@/components/SummarySheet";
import WaitingEntries from "@/components/WaitingEntries";
import Icon from "@/components/Icon";

export async function generateMetadata({ params }) {
  const { kind } = await params;
  return { title: kind === "summary" ? "Summary" : FORMS[kind]?.label ?? "Entries" };
}

// Rows of one form dated in other KRA years (they aren't in this sheet).
async function otherYears(userId, kind, year) {
  const rows = await query(
    "SELECT kra_year, COUNT(*) AS n, MAX(entry_date) AS last FROM entries WHERE user_id = ? AND kind = ? AND kra_year <> ? GROUP BY kra_year ORDER BY kra_year DESC",
    [userId, kind, year]
  );
  return rows.map((r) => ({ year: String(r.kra_year), count: Number(r.n), last: String(r.last ?? "").slice(0, 10) }));
}

// The entries as a workbook, like the KRA Excel file: tabs on top (Summary +
// one per form), the chosen sheet below. Forms dropped from the KRA keep a tab
// while they still have rows this year.
export default async function SheetPage({ params, searchParams }) {
  const { kind } = await params;
  const summary = kind === "summary";
  if (!summary && !isFormKey(kind)) notFound();
  const { user, year, kra } = await pageContext();
  const forms = allowedForms(kra.points);
  // All three reads at once (one round trip instead of two).
  const [counts, rows, outside] = await Promise.all([
    countByKind(user.id, year),
    listEntries(user.id, year, summary ? { limit: null } : { kind }),
    summary ? [] : otherYears(user.id, kind, year),
  ]);
  const extra = FORM_KEYS.filter((k) => !forms.includes(k) && counts[k] > 0);
  if (!summary && !forms.includes(kind) && !extra.includes(kind)) notFound();
  const inKra = summary || forms.includes(kind);
  const today = todayIso();
  const sp = (await searchParams) ?? {};
  const saved = sp.saved;
  const typeField = FORMS[kind]?.typeField;
  const types = summary ? [] : inKra ? allowedTypes(kind, kra.points) : typeField ? FORMS[kind].fields.find((f) => f.key === typeField).options : [];

  return (
    <>
      <PageHeader
        title="Entries"
        subtitle={`Your KRA workbook for ${year}: the same sheets as the Excel download`}
        actions={
          <>
            <Link href="/calendar" className="btn-secondary px-3 py-2 text-sm"><Icon name="calendar" className="h-4 w-4" /> Calendar</Link>
            <Link href="/import" className="btn-secondary hidden px-3 py-2 text-sm sm:inline-flex"><Icon name="upload" className="h-4 w-4" /> Import</Link>
          </>
        }
      />
      <WaitingEntries />
      {saved && !summary && (
        <p role="status" className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          <span>✓ Saved.</span>
          {inKra && <Link href={`/entries/${kind}/new`} className="font-medium underline">Add another</Link>}
        </p>
      )}

      <div className="-mx-3 md:mx-0">
        <div className="rounded-t-2xl bg-gray-100 md:rounded-t-2xl">
          <SheetTabs forms={forms} extra={extra} active={kind} counts={counts} />
        </div>
        <div className="overflow-hidden border border-gray-200 bg-white shadow-sm md:rounded-b-2xl">
          {summary ? (
            <SummarySheet cov={coverage(kra, rows, today)} kra={kra} year={year} name={user.name} today={today} />
          ) : (
            <SheetGrid
              key={kind}
              kind={kind}
              rows={rows.map((r) => ({ id: r.id, data: r.data }))}
              total={Math.max(counts[kind] ?? 0, rows.length)}
              types={types}
              today={today}
              initialMissing={sp.missing === "1"}
              outside={outside}
              inKra={inKra}
            />
          )}
        </div>
      </div>
    </>
  );
}
