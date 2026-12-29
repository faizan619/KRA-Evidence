import Link from "next/link";
import { pageContext } from "@/server/context";
import { listEntries } from "@/server/entries";
import { coverage } from "@/lib/coverage";
import { FORMS, allowedForms, formatDate, isRealDate, todayIso } from "@/lib/forms";
import PageHeader from "@/components/PageHeader";
import WaitingEntries from "@/components/WaitingEntries";

export const metadata = { title: "Add entry" };

// One everyday example per form, so it's obvious which one to pick.
const EXAMPLES = {
  worklog: "e.g. Built the leave-approval API, fixed a login bug",
  team: "e.g. Helped a junior with their first PR, ran a demo",
  github: "e.g. Created or worked on a repository",
  risk: "e.g. Spotted a risky dependency, wrote unit tests",
  review: "e.g. Reviewed a teammate's PR, or your code was reviewed",
  selfdev: "e.g. Finished a course, suggested an automation",
};

// ?date=YYYY-MM-DD (e.g. the calendar's "+") is passed on to the form chosen.
export default async function AddPage({ searchParams }) {
  const { user, year, kra } = await pageContext();
  const date = (await searchParams)?.date;
  const dateQuery = typeof date === "string" && isRealDate(date) ? `?date=${date}` : "";
  const forms = allowedForms(kra.points);
  const cov = coverage(kra, await listEntries(user.id, year, { limit: null }), todayIso());

  // Per form: how many KPI points it feeds, and how many still need evidence.
  const info = Object.fromEntries(forms.map((key) => [key, { points: 0, needed: 0 }]));
  for (const p of cov.sections.flatMap((s) => s.points)) {
    if (!p.form_key || !info[p.form_key] || p.rule === "accepted") continue;
    info[p.form_key].points++;
    if (p.rule !== "no_bugs" && p.rule !== "on_time" && p.status.tone === "bad") info[p.form_key].needed++;
  }
  const order = [...forms].sort((a, b) => (info[b].needed > 0) - (info[a].needed > 0));

  return (
    <>
      <PageHeader title="Add entry" subtitle={dateQuery ? `What did you do on ${formatDate(date, { year: true })}? Tap the closest match.` : "What did you do? Tap the closest match."} />
      <WaitingEntries />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {order.map((key) => {
          const form = FORMS[key];
          const { points, needed } = info[key];
          return (
            <Link key={key} href={`/entries/${key}/new${dateQuery}`} className="card group flex items-start gap-4 p-4 transition hover:border-gray-300 hover:shadow-md active:scale-[0.99]">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-lg font-bold text-white" style={{ background: form.color }}>
                {form.label[0]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-gray-900">{form.singular}</span>
                  <span className="text-gray-300 transition group-hover:translate-x-0.5 group-hover:text-gray-500">›</span>
                </span>
                <span className="block text-sm text-gray-600">{form.hint}</span>
                <span className="mt-1 block text-xs text-gray-400">{EXAMPLES[key]}</span>
                <span className="mt-2 flex flex-wrap gap-1.5">
                  {needed > 0 ? (
                    <span className="pill tone-warn">{needed} KPI point{needed === 1 ? "" : "s"} need{needed === 1 ? "s" : ""} this</span>
                  ) : (
                    <span className="pill tone-muted">Counts for {points} KPI point{points === 1 ? "" : "s"}</span>
                  )}
                </span>
              </span>
            </Link>
          );
        })}
      </div>
      {forms.includes("worklog") && (
        <p className="mt-6 text-center text-xs text-gray-500">
          Not sure? Most day-to-day work goes in <Link href={`/entries/worklog/new${dateQuery}`} className="font-medium text-brand underline">Work log</Link>.
        </p>
      )}
    </>
  );
}
