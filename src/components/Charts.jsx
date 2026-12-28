// Server-rendered SVG charts (no chart library, nothing to download).
import { FORMS, FORM_KEYS, formatDate, worklogTiming, todayIso } from "@/lib/forms";
import ScrollEnd from "./ScrollEnd";

const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

// Entries per month of the KRA year, stacked by form.
export function MonthlyChart({ entries, year }) {
  const start = Number(year.slice(0, 4));
  const buckets = MONTHS.map((_, i) => {
    const y = i < 9 ? start : start + 1;
    const m = ((i + 3) % 12) + 1;
    return { key: `${y}-${String(m).padStart(2, "0")}`, counts: {} };
  });
  const index = Object.fromEntries(buckets.map((b, i) => [b.key, i]));
  for (const e of entries) {
    const i = index[e.entry_date.slice(0, 7)];
    if (i !== undefined) buckets[i].counts[e.kind] = (buckets[i].counts[e.kind] ?? 0) + 1;
  }
  const totals = buckets.map((b) => Object.values(b.counts).reduce((a, n) => a + n, 0));
  const max = Math.max(4, ...totals);
  const W = 600, H = 200, padL = 24, padB = 22, bw = (W - padL) / 12;
  const kinds = FORM_KEYS.filter((k) => entries.some((e) => e.kind === k));
  const y = (n) => (H - padB) - (n / max) * (H - padB - 10);

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Entries per month">
        {[0, Math.round(max / 2), max].map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="#eef0f4" />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#9ca3af">{t}</text>
          </g>
        ))}
        {buckets.map((b, i) => {
          let acc = 0;
          return (
            <g key={b.key}>
              {kinds.map((k) => {
                const n = b.counts[k] ?? 0;
                if (!n) return null;
                const y0 = y(acc), y1 = y(acc + n);
                acc += n;
                return <rect key={k} x={padL + i * bw + bw * 0.2} y={y1} width={bw * 0.6} height={y0 - y1} fill={FORMS[k].color} rx="2"><title>{`${FORMS[k].label}: ${n}`}</title></rect>;
              })}
              {totals[i] > 0 && <text x={padL + i * bw + bw / 2} y={y(totals[i]) - 4} textAnchor="middle" fontSize="10" fill="#374151">{totals[i]}</text>}
              <text x={padL + i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="#6b7280">{MONTHS[i]}</text>
            </g>
          );
        })}
      </svg>
      {kinds.length > 0 && (
        <figcaption className="mt-2 flex flex-wrap gap-3 text-xs text-gray-600">
          {kinds.map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: FORMS[k].color }} />{FORMS[k].label}</span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}

const DAY = 86400000;
const toMs = (iso) => Date.parse(`${iso}T00:00:00Z`);

// Gantt-style task timeline for work logs: light bar = planned, solid bar =
// actual (green on time, red late/overdue, blue in progress), red line = today.
export function TaskTimeline({ entries, today = todayIso() }) {
  const logs = entries.filter((e) => e.kind === "worklog" && e.data.start_date);
  if (logs.length === 0) return <p className="py-6 text-center text-sm text-gray-500">Add work logs with dates to see the timeline.</p>;

  const t = toMs(today);
  const windowStart = t - 42 * DAY;
  const windowEnd = t + 21 * DAY;
  const rows = logs
    .filter((e) => {
      const end = toMs(e.data.actual_end || e.data.expected_end || today);
      return end >= windowStart && toMs(e.data.start_date) <= windowEnd;
    })
    .sort((a, b) => a.data.start_date.localeCompare(b.data.start_date))
    .slice(-14);
  if (rows.length === 0) return <p className="py-6 text-center text-sm text-gray-500">No tasks in the last 6 weeks.</p>;

  const labelW = 170, W = 760, rowH = 26, top = 24;
  const H = top + rows.length * rowH + 6;
  const x = (ms) => labelW + ((Math.min(Math.max(ms, windowStart), windowEnd) - windowStart) / (windowEnd - windowStart)) * (W - labelW - 8);
  // Monday gridlines
  const weeks = [];
  const firstMonday = windowStart + ((8 - new Date(windowStart).getUTCDay()) % 7) * DAY;
  for (let w = firstMonday; w <= windowEnd; w += 7 * DAY) weeks.push(w);

  return (
    <div>
      <ScrollEnd>
      <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[640px] w-full" role="img" aria-label="Task timeline">
        {weeks.map((w) => (
          <g key={w}>
            <line x1={x(w)} x2={x(w)} y1={top - 6} y2={H} stroke="#eef0f4" />
            <text x={x(w) + 2} y={12} fontSize="9" fill="#9ca3af">{formatDate(new Date(w).toISOString())}</text>
          </g>
        ))}
        {rows.map((e, i) => {
          const d = e.data;
          const yy = top + i * rowH;
          const timing = worklogTiming(d, today);
          const s = toMs(d.start_date);
          // Completed but no actual end: grey (not "in progress" forever).
          const noEnd = d.status === "Completed" && !d.actual_end;
          const color = noEnd ? "#9ca3af" : timing.onTime === "Late" || timing.onTime === "Overdue" ? "#ef4444" : d.actual_end ? "#22c55e" : "#3b82f6";
          const actualEnd = d.actual_end ? toMs(d.actual_end) : noEnd ? Math.min(t, toMs(d.expected_end || d.start_date)) : t;
          const text = String(d.description ?? "");
          const label = text.length > 28 ? `${text.slice(0, 27)}…` : text;
          return (
            <g key={e.id}>
              <text x={0} y={yy + 15} fontSize="11" fill="#374151"><title>{text}</title>{label}</text>
              {d.expected_end && <rect x={x(s)} y={yy + 4} width={Math.max(3, x(toMs(d.expected_end) + DAY) - x(s))} height={rowH - 10} rx="4" fill="#bfdbfe" />}
              <rect x={x(s)} y={yy + 8} width={Math.max(3, x(actualEnd + DAY) - x(s))} height={rowH - 18} rx="3" fill={color}>
                <title>{`${text}\n${d.start_date} → ${d.actual_end || (noEnd ? "?" : "now")}${d.expected_end ? ` (planned ${d.expected_end})` : ""}\n${noEnd ? "Completed – add the actual end date" : timing.onTime}`}</title>
              </rect>
            </g>
          );
        })}
        <line x1={x(t)} x2={x(t)} y1={top - 8} y2={H} stroke="#dc2626" strokeWidth="1.5" strokeDasharray="3 2" />
      </svg>
      </ScrollEnd>
      <div className="mt-2 flex flex-wrap gap-3 text-xs text-gray-600">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-blue-200" />Planned</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-blue-500" />In progress</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-green-500" />Done on time</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-red-500" />Late / overdue</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-gray-400" />Done, no actual end date</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 border-l-2 border-dashed border-red-600" />Today</span>
      </div>
    </div>
  );
}
