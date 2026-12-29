import Link from "next/link";
import { redirect } from "next/navigation";
import { pageContext } from "@/server/context";
import { listEntries, projectsOf } from "@/server/entries";
import { loadUserKra } from "@/server/kra";
import { queryOne } from "@/server/db";
import { coverage } from "@/lib/coverage";
import { entriesWithGaps, entryTitle, missesProof } from "@/lib/gaps";
import { FORMS, FORM_KEYS, formatDate as fmt, worklogTiming, todayIso, isRealDate } from "@/lib/forms";
import PageHeader from "@/components/PageHeader";
import NoKra from "@/components/NoKra";
import InstallButton from "@/components/InstallButton";
import Icon from "@/components/Icon";
import { MonthlyChart, TaskTimeline } from "@/components/Charts";

export const metadata = { title: "Dashboard" };

const TONE_DOT = { ok: "bg-emerald-500", warn: "bg-amber-400", bad: "bg-red-500", muted: "bg-gray-300", info: "bg-blue-500" };
const TONE_TEXT = { ok: "OK", warn: "needs attention", bad: "needs attention now", muted: "nothing yet", info: "" };
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const GAPS_SHOWN = 5; // rows visible in the red card
const GAPS_MAX = 50; // rows rendered at most (the rest: "see the sheet")
const PREV_LIMIT = 300; // last KRA year: newest entries checked
const PREV_SHOWN = 10; // last KRA year: rows rendered at most
const TODO_SHOWN = 5;
const CHIP = "inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-800 ring-1 ring-red-200";

// Only what the red card shows, so long descriptions never reach the page.
function slim(e) {
  const form = FORMS[e.kind];
  return {
    id: e.id,
    kind: e.kind,
    title: entryTitle(e.kind, e.data).slice(0, 140),
    date: e.data[form.dateField] ?? "",
    project: String(e.data.project ?? "").slice(0, 120),
    gaps: e.gaps,
  };
}

const countByKind = (rows) => {
  const counts = {};
  for (const r of rows) counts[r.kind] = (counts[r.kind] ?? 0) + 1;
  return FORM_KEYS.filter((k) => counts[k]).map((k) => ({ kind: k, n: counts[k] }));
};

// One entry that still needs something for the TL, with what's missing.
// Every red chip opens the entry at that field.
function GapRow({ row, readOnly }) {
  const form = FORMS[row.kind];
  const first = row.gaps[0];
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span className="mt-1 h-8 w-1 shrink-0 rounded-full" style={{ background: form.color }} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-1 text-sm font-medium text-gray-900">{row.title}</p>
        <p className="text-xs text-gray-500">{form.singular} · {fmt(row.date, { year: true })}{row.project ? ` · ${row.project}` : ""}</p>
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          <li className="sr-only">Missing:</li>
          {row.gaps.map((g) => (
            <li key={g.key}>
              {readOnly ? (
                <span title={g.why} className={CHIP}><span aria-hidden="true">＋</span>{g.label}</span>
              ) : (
                <Link
                  href={`/entries/${row.kind}/${row.id}?fix=${g.key}`}
                  title={g.why}
                  aria-label={`Missing: ${g.label}. ${g.why}`}
                  className={`${CHIP} hover:bg-red-100`}
                >
                  <span aria-hidden="true">＋</span>{g.label}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </div>
      {!readOnly && (
        <Link href={`/entries/${row.kind}/${row.id}?fix=${first.key}`} aria-label={`Fill in ${first.label} for ${row.title}`} className="btn-secondary shrink-0 px-3 py-1.5 text-xs">Fill in</Link>
      )}
    </li>
  );
}

function ProgressRing({ pct, tone }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const color = tone === "ok" ? "#10b981" : tone === "warn" ? "#f59e0b" : "#ef4444";
  return (
    <svg viewBox="0 0 100 100" className="h-28 w-28 shrink-0 -rotate-90" aria-hidden="true">
      <circle cx="50" cy="50" r={r} fill="none" stroke="#eef0f4" strokeWidth="10" />
      <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} />
    </svg>
  );
}

function TodoRow({ t, readOnly }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${TONE_DOT[t.tone]}`} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-1 text-sm font-medium text-gray-900">{t.title}</p>
        <p className="text-xs text-gray-500">{t.hint}</p>
      </div>
      {!readOnly && <Link href={t.href} className="btn-secondary shrink-0 px-3 py-1.5 text-xs">{t.cta}</Link>}
    </li>
  );
}

export default async function Dashboard({ searchParams }) {
  // allowNoKra: an admin who logs nothing (no KRA of their own) can still
  // open someone else's dashboard. Their own view still needs a KRA.
  const ctx = await pageContext({ allowNoKra: true });
  const sp = await searchParams;

  // Admins can open anyone's dashboard (read-only) with ?user=<id>.
  let subject = ctx.user;
  let kra = ctx.kra;
  const wantsOther = typeof sp.user === "string" && ctx.user.role === "admin" && /^\d+$/.test(sp.user) && Number(sp.user) !== ctx.user.id;
  if (wantsOther) {
    subject = await queryOne("SELECT id, name, email FROM users WHERE id = ?", [Number(sp.user)]);
    if (!subject) redirect("/admin/overview");
    kra = await loadUserKra(subject.id, ctx.year);
  } else if (!kra) {
    redirect("/my-kra");
  }
  const viewingOther = subject.id !== ctx.user.id;
  if (!kra) return <NoKra name={subject.name} userId={subject.id} />;

  // Filters: real dates only; From after To is ignored with a message.
  let from = isRealDate(sp.from) ? sp.from : "";
  let to = isRealDate(sp.to) ? sp.to : "";
  const badRange = Boolean(from && to && from > to);
  if (badRange) from = to = "";
  const filters = { project: typeof sp.project === "string" ? sp.project.slice(0, 120) : "", from, to };
  const filtered = Boolean(filters.project || filters.from || filters.to);

  const start = Number(ctx.year.slice(0, 4));
  const prevYear = `${start - 1}-${String(start % 100).padStart(2, "0")}`;
  const [entries, allEntries, prevEntries, projects] = await Promise.all([
    listEntries(subject.id, ctx.year, { ...filters, limit: null }),
    // The TL card always shows everything, whatever the filter.
    filtered ? listEntries(subject.id, ctx.year, { limit: null }) : null,
    listEntries(subject.id, prevYear, { limit: PREV_LIMIT }),
    projectsOf(subject.id),
  ]);
  const yearEntries = allEntries ?? entries;
  const today = todayIso();
  const cov = coverage(kra, entries, today);

  const gapped = entriesWithGaps(yearEntries).map(slim);
  const prevGapped = entriesWithGaps(prevEntries).map(slim);
  const prevMore = prevEntries.length >= PREV_LIMIT; // older ones weren't checked
  const gapEntries = gapped.length + prevGapped.length;
  const gapCount = [...gapped, ...prevGapped].reduce((n, e) => n + e.gaps.length, 0);
  const hasGaps = gapEntries > 0;
  const gapKinds = countByKind(gapped);
  const notListed = Math.max(0, gapped.length - GAPS_MAX);

  const logs = entries.filter((e) => e.kind === "worklog");
  const timings = logs.map((e) => worklogTiming(e.data, today));
  const finished = timings.filter((t) => t.onTime === "On time" || t.onTime === "Late");
  const onTime = finished.filter((t) => t.onTime === "On time").length;
  const overdue = timings.filter((t) => t.onTime === "Overdue").length;
  const bugs = logs.filter((e) => e.data.bug_in_prod === "Yes").length;
  const openRisks = entries.filter((e) => e.kind === "risk" && e.status === "Open").length;
  const openReviews = entries.filter((e) => e.kind === "review" && (e.status === "Open" || e.status === "In Progress")).length;
  // Same proof rule as the TL card and the KPI points (missesProof).
  const unproved = entries.filter((e) => missesProof(e.kind, e.data));
  const noProof = unproved.length;
  const noProofKinds = countByKind(unproved);
  const pct = cov.total ? Math.round((cov.done / cov.total) * 100) : 0;
  const tone = pct >= 80 ? "ok" : pct >= 40 ? "warn" : "bad";
  const base = viewingOther ? `/dashboard?user=${subject.id}` : "/dashboard";
  const you = viewingOther ? subject.name.split(" ")[0] : "you";

  const message = viewingOther
    ? pct >= 80 ? "Almost everything is covered." : pct >= 40 ? "Good progress; some points still need evidence." : "Most points don't have evidence yet."
    : pct >= 80 ? "Great going! Almost everything is covered." : pct >= 40 ? "Good progress. A few points still need evidence." : "Let's get started: log evidence for the points below.";

  // ---- What to do next: the most useful actions, worst first.
  const todo = [];
  if (overdue) todo.push({ tone: "bad", title: `${plural(overdue, "task")} past the expected end date`, hint: "Mark it done or agree a new end date", href: "/entries/worklog", cta: "Review" });
  if (bugs) todo.push({ tone: "bad", title: `${plural(bugs, "bug")} in production`, hint: "Add the root cause and fix to the work log", href: "/entries/worklog", cta: "View" });
  const points = cov.sections.flatMap((s) => s.points);
  for (const p of points) {
    if (!p.form_key || p.rule === "no_bugs" || p.rule === "accepted" || p.status.tone === "ok" || p.status.tone === "muted") continue;
    const needsNew = p.rule === "count" ? p.status.count < (p.target ?? 1) : p.status.count === 0;
    const needsProof = p.status.label.startsWith("Add proof");
    todo.push({
      tone: p.status.tone,
      title: p.text,
      hint: `${p.status.label} · ${FORMS[p.form_key].label}`,
      href: needsNew ? `/entries/${p.form_key}/new` : needsProof ? `/entries/${p.form_key}?missing=1` : `/entries/${p.form_key}`,
      cta: needsNew ? "Log it" : "Review",
    });
  }
  if (openRisks) todo.push({ tone: "warn", title: `${plural(openRisks, "risk")} still open`, hint: "Update the result when it's handled", href: "/entries/risk", cta: "Review" });
  if (openReviews) todo.push({ tone: "warn", title: `${plural(openReviews, "review comment")} not fixed yet`, hint: "Update the fix status", href: "/entries/review", cta: "Review" });
  todo.sort((a, b) => (a.tone === "bad" ? 0 : 1) - (b.tone === "bad" ? 0 : 1));

  const proofHref = viewingOther ? null : noProofKinds.length === 1 ? `/entries/${noProofKinds[0].kind}?missing=1` : noProof ? "#gaps-title" : null;
  const stats = [
    { label: "Finished on time", value: finished.length ? `${onTime}/${finished.length}` : "—", tone: !finished.length ? "muted" : onTime === finished.length ? "ok" : "warn" },
    { label: "Overdue now", value: overdue, tone: overdue ? "bad" : "ok" },
    { label: "Bugs in production", value: bugs, tone: bugs ? "bad" : "ok" },
    { label: "Missing proof", value: noProof, tone: noProof ? "warn" : "ok", href: proofHref },
  ];

  // ---- Missing for your TL: entries that can't be validated yet.
  const gapsCard = (yearEntries.length > 0 || hasGaps) && (
    <section className={`card mb-5 overflow-hidden ${hasGaps ? "ring-2 ring-red-200" : ""}`} aria-labelledby="gaps-title">
      <div className={`border-b px-4 py-3 ${hasGaps ? "border-red-700 bg-red-600 text-white" : "border-gray-100"}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="gaps-title" className="flex scroll-mt-20 items-center gap-2 font-semibold">
              {hasGaps
                ? <><span aria-hidden="true">⚠</span> {viewingOther ? "Missing for TL validation" : "Missing for your TL"}</>
                : viewingOther ? "Ready for TL validation" : "Ready for your TL"}
            </h2>
            <p className={`text-xs ${hasGaps ? "text-red-50" : "text-gray-600"}`}>
              {hasGaps
                ? `${plural(gapEntries, "entry", "entries")} need${gapEntries === 1 ? "s" : ""} ${plural(gapCount, "detail")} before ${gapEntries === 1 ? "it" : "they"} can be validated. Oldest first.`
                : "✓ Every entry has the proof and details your TL checks."}
              {filtered && " The filter doesn't apply to this list."}
            </p>
          </div>
          {hasGaps && (
            <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-sm font-bold text-red-700" aria-label={`${gapCount} missing details`}>{gapCount}</span>
          )}
        </div>
        {!viewingOther && gapKinds.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {gapKinds.map(({ kind, n }) => (
              <Link key={kind} href={`/entries/${kind}?missing=1`} className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-medium text-white ring-1 ring-white/40 hover:bg-white/25">
                Open in sheet: {n} in {FORMS[kind].label} →
              </Link>
            ))}
          </div>
        )}
      </div>
      {gapped.length > 0 && (
        <>
          <ul className="divide-y divide-gray-100">
            {gapped.slice(0, GAPS_SHOWN).map((r) => <GapRow key={r.id} row={r} readOnly={viewingOther} />)}
          </ul>
          {gapped.length > GAPS_SHOWN && (
            <details className="group border-t border-gray-100">
              <summary className="cursor-pointer list-none px-4 py-2.5 text-xs font-medium text-brand hover:underline">
                <span className="group-open:hidden">Show {Math.min(gapped.length, GAPS_MAX) - GAPS_SHOWN} more</span>
                <span className="hidden group-open:inline">Show fewer</span>
              </summary>
              <ul className="divide-y divide-gray-100 border-t border-gray-100">
                {gapped.slice(GAPS_SHOWN, GAPS_MAX).map((r) => <GapRow key={r.id} row={r} readOnly={viewingOther} />)}
              </ul>
              {notListed > 0 && (
                <p className="border-t border-gray-100 px-4 py-2.5 text-xs text-gray-600">
                  {plural(notListed, "more entry", "more entries")} not listed here.
                  {!viewingOther && <> See them all in the sheet: {gapKinds.map(({ kind }, i) => (
                    <span key={kind}>{i > 0 && ", "}<Link href={`/entries/${kind}?missing=1`} className="font-medium text-brand underline">{FORMS[kind].label}</Link></span>
                  ))}.</>}
                </p>
              )}
            </details>
          )}
        </>
      )}
      {prevGapped.length > 0 && (
        <div className="border-t-2 border-red-100">
          <h3 className="bg-red-50 px-4 py-2 text-xs font-semibold text-red-800">
            From last KRA year ({prevYear}): {prevMore ? "at least " : ""}{plural(prevGapped.length, "entry", "entries")}
          </h3>
          <ul className="divide-y divide-gray-100">
            {prevGapped.slice(0, PREV_SHOWN).map((r) => <GapRow key={r.id} row={r} readOnly={viewingOther} />)}
          </ul>
          {prevGapped.length > PREV_SHOWN && (
            <p className="border-t border-gray-100 px-4 py-2.5 text-xs text-gray-600">
              {plural(prevGapped.length - PREV_SHOWN, "more entry", "more entries")} from {prevYear}. Fix the ones above first; the rest will move up.
            </p>
          )}
        </div>
      )}
    </section>
  );

  return (
    <>
      <PageHeader
        title={viewingOther ? subject.name : `Hi, ${ctx.user.name.split(" ")[0]} 👋`}
        subtitle={`${kra.name} · KRA year ${ctx.year}${viewingOther ? " · read-only" : ""}`}
        actions={
          !viewingOther && (
            <>
              <Link href="/add" className="btn-primary hidden md:inline-flex"><Icon name="plus" /> Add entry</Link>
              <a href="/api/export" className="btn-secondary hidden md:inline-flex"><Icon name="download" /> Excel</a>
            </>
          )
        }
      />
      {!viewingOther && <InstallButton className="mb-4 md:hidden" />}

      {/* Gaps first, so the red card is seen at first glance (also on phones). */}
      {hasGaps && gapsCard}

      {/* ---- Progress */}
      <section className="card mb-5 p-4 md:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <div className="relative">
              <ProgressRing pct={pct} tone={tone} />
              <span className="absolute inset-0 flex items-center justify-center text-2xl font-bold text-gray-900">{pct}%</span>
            </div>
            <div>
              <p className="text-lg font-semibold text-gray-900">{cov.done} of {cov.total} KPI points covered</p>
              <p className="text-sm text-gray-600">{message}</p>
              {hasGaps && (
                <a href="#gaps-title" className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-semibold text-white hover:bg-red-700">
                  <span aria-hidden="true">⚠</span> {gapCount} missing for {viewingOther ? "TL" : "your TL"}
                </a>
              )}
              {filtered && <p className="mt-1 text-xs text-amber-700">Showing filtered entries only</p>}
            </div>
          </div>
          <dl className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4 md:ml-auto md:max-w-xl">
            {stats.map((s) => {
              const inner = (
                <>
                  <dt className="flex items-center gap-1.5 text-xs text-gray-500">
                    <span className={`h-2 w-2 rounded-full ${TONE_DOT[s.tone]}`} />{s.label}
                    {TONE_TEXT[s.tone] && <span className="sr-only">({TONE_TEXT[s.tone]})</span>}
                  </dt>
                  <dd className="mt-0.5 text-xl font-bold text-gray-900">{s.value}</dd>
                </>
              );
              return s.href ? (
                <Link key={s.label} href={s.href} className="block rounded-xl bg-gray-50 px-3 py-2.5 hover:bg-gray-100">{inner}</Link>
              ) : (
                <div key={s.label} className="rounded-xl bg-gray-50 px-3 py-2.5">{inner}</div>
              );
            })}
          </dl>
        </div>
      </section>

      {!hasGaps && gapsCard}

      {/* ---- What to do next */}
      <section className="card mb-5 overflow-hidden">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
          <h2 className="font-semibold">{viewingOther ? "Needs attention" : "What to do next"}</h2>
          {todo.length > 0 && <span className="pill tone-muted">{todo.length}</span>}
        </div>
        {todo.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-gray-600">🎉 All caught up. Nothing needs attention right now.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {todo.slice(0, TODO_SHOWN).map((t, n) => <TodoRow key={n} t={t} readOnly={viewingOther} />)}
          </ul>
        )}
        {todo.length > TODO_SHOWN && (
          <details className="group border-t border-gray-100">
            <summary className="cursor-pointer list-none px-4 py-2.5 text-xs font-medium text-brand hover:underline">
              <span className="group-open:hidden">Show all ({todo.length - TODO_SHOWN} more)</span>
              <span className="hidden group-open:inline">Show fewer</span>
            </summary>
            <ul className="divide-y divide-gray-100 border-t border-gray-100">
              {todo.slice(TODO_SHOWN).map((t, n) => <TodoRow key={n} t={t} readOnly={viewingOther} />)}
            </ul>
          </details>
        )}
      </section>

      {/* ---- KPI points by KRA */}
      <section className="mb-5">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="font-semibold">{viewingOther ? "KPI points" : "Your KPI points"}</h2>
          {!viewingOther && <Link href="/my-kra" className="text-xs font-medium text-brand hover:underline">View my KRA</Link>}
        </div>
        <div className="space-y-3">
          {cov.sections.map((section) => {
            const scored = section.points.filter((p) => p.rule !== "accepted");
            const ok = scored.filter((p) => p.status.tone === "ok").length;
            const complete = ok === scored.length;
            return (
              <details key={section.id} open={!complete} className="card group overflow-hidden">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                      <span className="truncate">{section.name}</span>
                      {complete && scored.length > 0 && <span className="text-emerald-600">✓</span>}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 max-w-48 flex-1 overflow-hidden rounded-full bg-gray-100">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${scored.length ? (ok / scored.length) * 100 : 100}%` }} />
                      </div>
                      <span className="text-xs text-gray-500">{scored.length ? `${ok}/${scored.length} done` : "Nothing to log"} · weight {section.weight}</span>
                    </div>
                  </div>
                  <span className="text-lg text-gray-400 transition group-open:rotate-90">›</span>
                </summary>
                <ul className="divide-y divide-gray-100 border-t border-gray-100">
                  {section.points.map((point) => {
                    const linked = !viewingOther && point.form_key;
                    const proofLink = point.status.label.startsWith("Add proof");
                    const row = (
                      <>
                        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${TONE_DOT[point.status.tone]}`} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm text-gray-700">{point.text}</span>
                          {point.form_key && point.rule !== "no_bugs" && (
                            <span className="text-xs text-gray-400">{FORMS[point.form_key].label} · {plural(point.status.count, "entry", "entries")}</span>
                          )}
                        </span>
                        <span className={`pill tone-${point.status.tone} shrink-0`}>{point.status.label}</span>
                      </>
                    );
                    return (
                      <li key={point.id}>
                        {linked ? (
                          <Link href={`/entries/${point.form_key}${proofLink ? "?missing=1" : ""}`} className="flex items-start gap-3 px-4 py-2.5 hover:bg-gray-50">{row}</Link>
                        ) : (
                          <div className="flex items-start gap-3 px-4 py-2.5">{row}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </details>
            );
          })}
        </div>
      </section>

      {/* ---- Activity */}
      <section className="mb-2">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 className="font-semibold">Activity</h2>
        </div>
        <details open={filtered || badRange} className="card mb-3 overflow-hidden">
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
            <Icon name="search" className="h-4 w-4 text-gray-400" />
            <span className="font-medium text-gray-700">Filter</span>
            {filtered ? (
              <>
                {filters.project && <span className="pill tone-info">{filters.project}</span>}
                {filters.from && filters.to && <span className="pill tone-info">{fmt(filters.from)} – {fmt(filters.to)}</span>}
                {filters.from && !filters.to && <span className="pill tone-info">From {fmt(filters.from)}</span>}
                {!filters.from && filters.to && <span className="pill tone-info">Until {fmt(filters.to)}</span>}
              </>
            ) : (
              <span className="text-xs text-gray-500">All projects, whole year</span>
            )}
          </summary>
          {badRange && <p className="border-t border-gray-100 px-3 pt-2 text-xs text-red-700">&quot;From&quot; was after &quot;To&quot;, so the dates were ignored. Pick From first, then a later To.</p>}
          <form method="get" className="flex flex-wrap items-end gap-3 border-t border-gray-100 p-3">
            {viewingOther && <input type="hidden" name="user" value={subject.id} />}
            <label className="min-w-36 flex-1">
              <span className="label text-xs">Project</span>
              <select name="project" defaultValue={filters.project} className="field py-2">
                <option value="">All projects</option>
                {projects.map((p) => <option key={p}>{p}</option>)}
              </select>
            </label>
            <label className="min-w-32 flex-1">
              <span className="label text-xs">From</span>
              <input type="date" name="from" defaultValue={filters.from} className="field py-2" />
            </label>
            <label className="min-w-32 flex-1">
              <span className="label text-xs">To</span>
              <input type="date" name="to" defaultValue={filters.to} className="field py-2" />
            </label>
            <div className="flex gap-2">
              <button className="btn-primary py-2">Apply</button>
              {(filtered || badRange) && <Link href={base} className="btn-secondary py-2">Clear</Link>}
            </div>
          </form>
        </details>

        <div className="grid gap-4 lg:grid-cols-5">
          <section className="card min-w-0 p-4 lg:col-span-3">
            <h3 className="font-semibold">Recent tasks</h3>
            <p className="mb-3 text-xs text-gray-500">Work logs from the last 6 weeks against their planned dates</p>
            <TaskTimeline entries={entries} today={today} />
          </section>
          <section className="card min-w-0 p-4 lg:col-span-2">
            <h3 className="font-semibold">Entries per month</h3>
            <p className="mb-3 text-xs text-gray-500">How much {you} logged in each month of the KRA year</p>
            <MonthlyChart entries={entries} year={ctx.year} />
          </section>
        </div>
      </section>
    </>
  );
}
