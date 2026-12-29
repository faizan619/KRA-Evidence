import Link from "next/link";
import { requireUser } from "@/server/session";
import { query } from "@/server/db";
import { loadUserKra } from "@/server/kra";
import { listEntries } from "@/server/entries";
import { coverage } from "@/lib/coverage";
import { entriesWithGaps, missesProof } from "@/lib/gaps";
import { formatDate, kraYearOf, todayIso } from "@/lib/forms";
import PageHeader from "@/components/PageHeader";
import Icon from "@/components/Icon";

export const metadata = { title: "Team overview" };

const DAY = 86400000;
const QUIET_DAYS = 14; // no entry for this long = worth a nudge
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
const toneOf = (pct) => (pct >= 80 ? "ok" : pct >= 40 ? "warn" : "bad");
const BAR = { ok: "bg-emerald-500", warn: "bg-amber-400", bad: "bg-red-500" };

export default async function Overview() {
  await requireUser({ admin: true });
  const today = todayIso();
  const year = kraYearOf(today);
  const users = await query("SELECT id, name, email FROM users WHERE is_active = TRUE ORDER BY name");
  const rows = await Promise.all(
    users.map(async (u) => {
      const kra = await loadUserKra(u.id, year);
      const entries = kra ? await listEntries(u.id, year, { limit: null }) : [];
      const cov = kra ? coverage(kra, entries, today) : null;
      const missing = cov ? cov.sections.flatMap((s) => s.points).filter((p) => p.status.tone === "bad").length : 0;
      const last = entries[0]?.entry_date ?? null;
      const quietFor = last ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / DAY) : null;
      const pct = cov?.total ? Math.round((cov.done / cov.total) * 100) : 0;
      // Same numbers as the person's dashboard: the red card's entries and
      // the "Missing proof" stat (one proof rule, missesProof).
      const gaps = entriesWithGaps(entries).length;
      const noProof = entries.filter((e) => missesProof(e.kind, e.data)).length;

      // The one thing worth saying about this person, worst first.
      let issue = null;
      if (!kra) issue = { tone: "bad", text: "KRA not set up yet" };
      else if (!entries.length) issue = { tone: "bad", text: "Nothing logged yet" };
      else if (quietFor >= QUIET_DAYS) issue = { tone: "warn", text: `No entry for ${quietFor} days` };
      else if (missing) issue = { tone: pct < 40 ? "bad" : "warn", text: `${missing} KPI point${missing === 1 ? "" : "s"} with no evidence` };
      else if (gaps) issue = { tone: "warn", text: `${gaps} entr${gaps === 1 ? "y" : "ies"} missing details for TL validation` };

      return { ...u, kra, cov, pct, last, issue, gaps, noProof, count: entries.length };
    })
  );

  const withKra = rows.filter((r) => r.kra);
  const avg = withKra.length ? Math.round(withKra.reduce((a, r) => a + r.pct, 0) / withKra.length) : 0;
  const onTrack = withKra.filter((r) => r.pct >= 80).length;
  const needHelp = rows.filter((r) => r.issue?.tone === "bad").length;
  const notSetUp = rows.length - withKra.length;
  // Who needs attention first: no KRA, then lowest coverage.
  const sorted = [...rows].sort((a, b) => (a.kra ? 1 : 0) - (b.kra ? 1 : 0) || a.pct - b.pct || a.name.localeCompare(b.name, "en"));

  const summary = [
    { label: "Team average", value: `${avg}%`, tone: toneOf(avg) },
    { label: "On track (80%+)", value: onTrack, tone: "ok" },
    { label: "Need a nudge", value: needHelp, tone: needHelp ? "bad" : "ok" },
    { label: "KRA not set up", value: notSetUp, tone: notSetUp ? "warn" : "ok" },
  ];

  return (
    <>
      <PageHeader title="Team overview" subtitle={`KRA year ${year} · ${rows.length} active ${rows.length === 1 ? "person" : "people"} · people needing attention first`} />

      <section className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {summary.map((s) => (
          <div key={s.label} className="card p-3">
            <p className="flex items-center gap-1.5 text-xs text-gray-500"><span className={`h-2 w-2 rounded-full ${BAR[s.tone]}`} />{s.label}</p>
            <p className="mt-1 text-2xl font-bold text-gray-900">{s.value}</p>
          </div>
        ))}
      </section>

      {rows.length === 0 ? (
        <div className="card p-8 text-center text-sm text-gray-600">
          No active people yet. <Link href="/admin/users" className="font-medium text-brand underline">Add someone</Link>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {sorted.map((r) => {
            const tone = toneOf(r.pct);
            return (
              <div key={r.id} className="card flex flex-col overflow-hidden transition hover:border-gray-300">
                <Link href={r.kra ? `/dashboard?user=${r.id}` : `/my-kra?user=${r.id}`} className="flex-1 p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand">{initials(r.name)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-gray-900">{r.name}</p>
                      <p className="truncate text-xs text-gray-500">{r.kra ? (r.kra.personal ? "Own KRA" : r.kra.name) : "No KRA"}</p>
                    </div>
                    {r.kra && <span className="text-xl font-bold text-gray-900">{r.pct}%</span>}
                  </div>
                  {r.kra && (
                    <>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100">
                        <div className={`h-full rounded-full ${BAR[tone]}`} style={{ width: `${r.pct}%` }} />
                      </div>
                      <p className="mt-2 text-xs text-gray-500">
                        {r.cov.done} of {r.cov.total} points covered · {r.count} entr{r.count === 1 ? "y" : "ies"}
                        {r.last && <> · last on {formatDate(r.last)}</>}
                      </p>
                    </>
                  )}
                  <p className={`mt-2 text-sm font-medium ${r.issue ? (r.issue.tone === "bad" ? "text-red-600" : "text-amber-700") : "text-emerald-700"}`}>
                    {r.issue ? r.issue.text : "✓ All good"}
                  </p>
                </Link>
                {r.kra && r.gaps > 0 && (
                  <Link href={`/dashboard?user=${r.id}#gaps-title`} className="flex items-center gap-1.5 border-t border-red-100 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100">
                    <span aria-hidden="true">⚠</span>
                    {r.gaps} entr{r.gaps === 1 ? "y" : "ies"} missing for TL{r.noProof > 0 && ` (${r.noProof} without proof)`}
                    <span className="ml-auto" aria-hidden="true">→</span>
                  </Link>
                )}
                <div className="flex border-t border-gray-100 text-xs font-medium">
                  {r.kra ? (
                    <>
                      <Link href={`/dashboard?user=${r.id}`} className="flex-1 px-3 py-2 text-center text-gray-600 hover:bg-gray-50">Dashboard</Link>
                      <a href={`/api/export?user=${r.id}`} className="flex flex-1 items-center justify-center gap-1 border-l border-gray-100 px-3 py-2 text-gray-600 hover:bg-gray-50"><Icon name="download" className="h-3.5 w-3.5" /> Excel</a>
                    </>
                  ) : (
                    <Link href={`/my-kra?user=${r.id}`} className="flex-1 px-3 py-2 text-center text-brand hover:bg-brand-50/60">Set up their KRA</Link>
                  )}
                  <Link href={`/admin/users/${r.id}`} className="flex-1 border-l border-gray-100 px-3 py-2 text-center text-gray-600 hover:bg-gray-50">Account</Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
