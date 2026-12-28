// Edit history of one entry (server component). Every change made from the
// form, the sheet or an import is listed with who made it and when.
import { APP_TIME_ZONE, FORMS, formatDate } from "@/lib/forms";

const stamp = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIME_ZONE, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
});
const when = (d) => (d ? stamp.format(new Date(d)) : "");

function Value({ field, value }) {
  if (value === "" || value == null) return <span className="text-gray-400 italic">empty</span>;
  const text = field?.type === "date" ? formatDate(value, { year: true }) : String(value);
  // Long values are cut; the hover text is capped too (it's in the page HTML).
  const full = String(value);
  return <span className="break-words" title={text.length > 120 ? (full.length > 300 ? `${full.slice(0, 300)}…` : full) : undefined}>{text.length > 120 ? `${text.slice(0, 120)}…` : text}</span>;
}

export default function EntryHistory({ kind, history, userId }) {
  const form = FORMS[kind];
  const fieldOf = (key) => form.fields.find((f) => f.key === key);
  const { ready, rows } = history;
  const total = history.total ?? rows.length;
  const edits = history.edits ?? rows.filter((r) => r.action === "update").length;
  const createdAt = history.createdAt ?? rows.find((r) => r.action === "create")?.created_at ?? null;
  const last = rows[0]?.created_at;
  let summary = "No changes recorded yet";
  if (!ready) summary = "Not switched on yet";
  else if (edits > 0) summary = `${edits} change${edits === 1 ? "" : "s"} · last ${when(last)}${createdAt ? ` · created ${when(createdAt)}` : ""}`;
  else if (createdAt) summary = `Created ${when(createdAt)} · no changes since`;

  return (
    <details id="history" className="card group mt-6 scroll-mt-4 overflow-hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 md:px-6">
        <span>
          <span className="block text-sm font-semibold text-gray-800">Edit history</span>
          <span className="block text-xs text-gray-500">{summary}</span>
        </span>
        <span className="text-lg text-gray-400 transition group-open:rotate-90">›</span>
      </summary>
      <div className="border-t border-gray-100 px-4 py-3 md:px-6">
        {!ready ? (
          <p className="text-sm text-gray-600">Edit history needs a one-time database update. Ask your admin to run <code className="rounded bg-gray-100 px-1">npm run db:setup</code>.</p>
        ) : (
          <ol className="relative space-y-4 border-l border-gray-200 pl-4">
            {rows.map((r) => {
              const by = r.actor_id === userId ? "You" : r.actor ?? "Someone";
              const changes = r.action === "update" ? Object.entries(r.changes ?? {}) : [];
              return (
                <li key={r.id} className="relative">
                  <span className={`absolute top-1.5 -left-[21px] h-2.5 w-2.5 rounded-full ring-2 ring-white ${r.action === "create" ? "bg-emerald-500" : "bg-brand"}`} />
                  <p className="text-xs text-gray-500">
                    <span className="font-medium text-gray-700">{by}</span> {r.action === "create" ? "created this entry" : `changed ${changes.length === 1 ? "1 field" : `${changes.length} fields`}`} · {when(r.created_at)}
                  </p>
                  {changes.length > 0 && (
                    <ul className="mt-1 space-y-1">
                      {changes.map(([key, [before, after]]) => (
                        <li key={key} className="text-sm text-gray-800">
                          <span className="font-medium">{fieldOf(key)?.label ?? key}:</span>{" "}
                          <span className="text-gray-500 line-through decoration-gray-300"><Value field={fieldOf(key)} value={before} /></span>
                          {" → "}
                          <Value field={fieldOf(key)} value={after} />
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
            {total > rows.length && (
              <li className="text-xs text-gray-500">
                Showing the latest {rows.length} of {total} changes.{createdAt && !rows.some((r) => r.action === "create") ? ` Created ${when(createdAt)}.` : ""}
              </li>
            )}
            {!createdAt && <li className="text-xs text-gray-400">Changes made before edit history was switched on aren&apos;t listed.</li>}
          </ol>
        )}
      </div>
    </details>
  );
}
