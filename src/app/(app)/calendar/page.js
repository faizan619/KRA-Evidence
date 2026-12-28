import Link from "next/link";
import { pageContext } from "@/server/context";
import { listEntries } from "@/server/entries";
import { FORMS, allowedForms, kraYearOf, todayIso, MIN_YEAR, MAX_YEAR } from "@/lib/forms";
import { entryGaps, entryTitle } from "@/lib/gaps";
import PageHeader from "@/components/PageHeader";
import Icon from "@/components/Icon";

export const metadata = { title: "Calendar" };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SHOWN = 3;
const LOOKBACK_MONTHS = 6; // open work logs started this long ago can still be due this month
const pad = (n) => String(n).padStart(2, "0");
const shift = (y, m, by) => {
  const i = y * 12 + (m - 1) + by;
  return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`;
};
const inRange = (month) => {
  const y = Number(month.slice(0, 4));
  return y >= MIN_YEAR && y <= MAX_YEAR;
};

function Item({ item, phone = false }) {
  const form = FORMS[item.e.kind];
  return (
    <Link
      href={`/entries/${item.e.kind}/${item.e.id}`}
      title={`${form.singular}: ${entryTitle(item.e.kind, item.e.data)}${item.due ? " (expected end)" : ""}${item.gaps ? ` · ${item.gaps} missing for your TL` : ""}`}
      className={`flex min-w-0 items-center gap-1 rounded-md px-1.5 leading-tight hover:brightness-95 ${phone ? "py-1.5 text-xs" : "py-0.5 text-[11px]"} ${
        item.due ? (item.late ? "bg-red-50 text-red-800 ring-1 ring-red-200" : "bg-white text-gray-700 ring-1 ring-gray-300") : "bg-gray-50 text-gray-800"
      }`}
    >
      <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: form.color }} />
      {item.due && <span className="shrink-0 font-semibold">{item.late ? "Overdue" : "Due"}</span>}
      <span className="truncate">{entryTitle(item.e.kind, item.e.data)}</span>
      {item.gaps > 0 && (
        <>
          {!phone && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-red-600" aria-hidden="true" />}
          {phone && <span className="ml-auto shrink-0 rounded-full bg-red-50 px-1.5 text-[10px] font-semibold text-red-700 ring-1 ring-red-200" aria-hidden="true">{item.gaps} missing</span>}
          <span className="sr-only">, {item.gaps} missing for your TL</span>
        </>
      )}
    </Link>
  );
}

// Month view of everything logged: each entry on its date, plus open work
// logs on their expected end date ("Due"). Red dot = missing something for the TL.
export default async function CalendarPage({ searchParams }) {
  const { user, kra } = await pageContext();
  const today = todayIso();
  const sp = await searchParams;
  const month = typeof sp?.m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m) && inRange(sp.m) ? sp.m : today.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const last = `${month}-${pad(days)}`;
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday first

  // Entries dated in this month (a month never crosses KRA years), plus open
  // work logs started up to LOOKBACK_MONTHS earlier that may be due this
  // month, which can sit in the previous KRA year (e.g. started in March,
  // due in April).
  const lookFrom = `${shift(y, m, -LOOKBACK_MONTHS)}-01`;
  const years = [...new Set([kraYearOf(lookFrom), kraYearOf(first)])];
  const lists = await Promise.all([
    listEntries(user.id, kraYearOf(first), { from: first, to: last, limit: null }),
    ...years.map((yr) => listEntries(user.id, yr, { kind: "worklog", from: lookFrom, to: last, limit: null })),
  ]);
  const entries = [...new Map(lists.flat().map((e) => [e.id, e])).values()];
  const byDay = {};
  const add = (date, item) => (byDay[date] ??= []).push(item);
  for (const e of entries) {
    const form = FORMS[e.kind];
    const date = e.data[form.dateField];
    const gaps = entryGaps(e.kind, e.data).length;
    if (date >= first && date <= last) add(date, { e, gaps, due: false });
    const due = e.kind === "worklog" && e.data.expected_end;
    if (due && due >= first && due <= last && !e.data.actual_end && e.data.status !== "Completed" && due !== date) {
      add(due, { e, gaps, due: true, late: due < today });
    }
  }
  const total = Object.values(byDay).reduce((n, list) => n + list.filter((i) => !i.due).length, 0);
  const missing = Object.values(byDay).reduce((n, list) => n + list.filter((i) => !i.due && i.gaps > 0).length, 0);
  const prev = shift(y, m, -1);
  const next = shift(y, m, 1);
  const forms = allowedForms(kra.points);

  const cells = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  const listDays = Object.keys(byDay).sort();

  return (
    <>
      <PageHeader
        title="Calendar"
        subtitle={
          <>
            {total} entr{total === 1 ? "y" : "ies"} in {MONTHS[m - 1]} {y}
            {missing > 0 && <> · <Link href="/dashboard#gaps-title" className="font-semibold text-red-700 hover:underline">{missing} missing for your TL</Link></>}
          </>
        }
        actions={<Link href="/add" className="btn-primary hidden md:inline-flex"><Icon name="plus" /> Add entry</Link>}
      />

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 px-3 py-2.5">
          {inRange(prev) ? <Link href={`/calendar?m=${prev}`} className="rounded-lg p-2 text-gray-600 hover:bg-gray-100" aria-label="Previous month"><Icon name="back" className="h-4 w-4" /></Link> : <span className="w-8" />}
          <h2 className="min-w-36 text-center font-semibold">{MONTHS[m - 1]} {y}</h2>
          {inRange(next) ? <Link href={`/calendar?m=${next}`} className="rounded-lg p-2 text-gray-600 hover:bg-gray-100" aria-label="Next month"><Icon name="chevron" className="h-4 w-4" /></Link> : <span className="w-8" />}
          {month !== today.slice(0, 7) && <Link href="/calendar" className="btn-secondary px-3 py-1.5 text-xs">Today</Link>}
          <div className="ml-auto hidden flex-wrap items-center gap-3 text-[11px] text-gray-500 lg:flex">
            {forms.map((k) => <span key={k} className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: FORMS[k].color }} />{FORMS[k].label}</span>)}
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-600" />Missing for your TL</span>
          </div>
        </div>

        {/* Month grid (tablet and desktop) */}
        <div className="hidden md:block">
          <div className="grid grid-cols-7 border-b border-gray-100 bg-gray-50 text-center text-xs font-medium text-gray-500">
            {WEEKDAYS.map((d) => <div key={d} className="py-1.5">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {cells.map((date, i) => {
              const items = date ? byDay[date] ?? [] : [];
              const weekend = i % 7 >= 5;
              return (
                <div key={date ?? `x${i}`} className={`min-h-28 border-r border-b border-gray-100 p-1.5 ${!date ? "bg-gray-50/60" : weekend ? "bg-gray-50/40" : ""}`}>
                  {date && (
                    <>
                      <div className="mb-1 flex items-center justify-between">
                        <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${date === today ? "bg-brand font-bold text-white" : "text-gray-600"}`}>{Number(date.slice(8))}</span>
                        {date <= today && <Link href={`/add?date=${date}`} className="rounded px-1.5 text-sm text-gray-500 hover:bg-gray-100 hover:text-gray-800" aria-label={`Add an entry on ${Number(date.slice(8))} ${MONTHS[m - 1]}`}>+</Link>}
                      </div>
                      <div className="space-y-0.5">
                        {items.slice(0, SHOWN).map((item) => <Item key={`${item.e.id}${item.due ? "d" : ""}`} item={item} />)}
                        {items.length > SHOWN && (
                          <details className="text-[11px]">
                            <summary className="cursor-pointer list-none px-1.5 font-medium text-brand hover:underline">+{items.length - SHOWN} more</summary>
                            <div className="mt-0.5 space-y-0.5">{items.slice(SHOWN).map((item) => <Item key={`${item.e.id}${item.due ? "d" : ""}`} item={item} />)}</div>
                          </details>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Day list (phone) */}
        <div className="md:hidden">
          {listDays.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-gray-500">Nothing logged in {MONTHS[m - 1]}.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {listDays.map((date) => {
                const dow = WEEKDAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7];
                return (
                  <li key={date} className="flex gap-3 px-3 py-2.5">
                    <div className={`w-11 shrink-0 rounded-lg py-1 text-center ${date === today ? "bg-brand text-white" : "bg-gray-50 text-gray-700"}`}>
                      <p className="text-[10px] uppercase">{dow}</p>
                      <p className="text-lg leading-none font-bold">{Number(date.slice(8))}</p>
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      {byDay[date].map((item) => <Item key={`${item.e.id}${item.due ? "d" : ""}`} item={item} phone />)}
                    </div>
                    {date <= today && (
                      <Link href={`/add?date=${date}`} className="shrink-0 self-start rounded-lg px-2 py-1.5 text-xs font-medium text-brand hover:bg-gray-100" aria-label={`Add an entry on ${Number(date.slice(8))} ${MONTHS[m - 1]}`}>+ Add</Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-1 px-1 text-xs text-gray-500">
        <span className="inline-flex items-center gap-1 font-medium text-red-700"><span className="h-2 w-2 rounded-full bg-red-600" aria-hidden="true" />Red dot</span>
        <span>= missing something for your TL (open the entry to fill it in).</span>
        <span>Entries show on their date. Open work logs also show on their expected end date as <b>Due</b> (red once overdue).</span>
      </p>
    </>
  );
}
