"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCsrf } from "@/components/Csrf";
import Icon from "@/components/Icon";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Step 1: pick (or drop) a file -> we check it and show what would be imported.
// Step 2: "Import N rows" sends the same file again with commit=1. Nothing is
// saved unless every row is OK.
export default function ImportForm() {
  const csrf = useCsrf();
  const router = useRouter();
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [report, setReport] = useState(null);
  const [dragging, setDragging] = useState(false);

  async function send(chosen, commit) {
    if (!chosen) return;
    setBusy(commit ? "import" : "check");
    setError(null);
    try {
      // Read first: a file changed in Excel since it was chosen can't be sent.
      let bytes;
      try {
        bytes = await chosen.arrayBuffer();
      } catch {
        throw new Error("The file changed since you chose it. Choose it again (tap the box above, or drop it there).");
      }
      const body = new FormData();
      body.set("file", new Blob([bytes], { type: chosen.type }), chosen.name);
      body.set("commit", commit ? "1" : "0");
      const response = await fetch("/api/import", { method: "POST", headers: { "x-csrf-token": csrf }, body });
      const json = await response.json().catch(() => ({}));
      // A refused commit still says which rows need fixing.
      if (json.sheets) setReport(json);
      if (!json.ok) throw new Error(json.error ?? (commit ? "The import failed. Nothing was saved." : "Could not check the file. Please try again."));
      if (commit) router.refresh();
    } catch (e) {
      setError(e.message === "Failed to fetch" ? "No network. Try again when you're online." : e.message);
    } finally {
      setBusy(false);
    }
  }

  function choose(chosen) {
    if (!chosen) return;
    if (!/\.xlsx$/i.test(chosen.name)) {
      setError("Only .xlsx files can be imported. In Excel: File > Save As > Excel Workbook (.xlsx).");
      return;
    }
    setFile(chosen);
    setReport(null);
    send(chosen, false);
  }

  function pick(e) {
    const chosen = e.target.files?.[0];
    // Cleared so choosing the same (fixed) file again checks it again.
    e.target.value = "";
    choose(chosen);
  }

  function drop(e) {
    e.preventDefault();
    setDragging(false);
    if (busy) return;
    choose(e.dataTransfer.files?.[0]);
  }

  function reset() {
    setFile(null);
    setReport(null);
    setError(null);
    if (input.current) input.current.value = "";
  }

  const done = report?.committed;
  const notInKra = report?.sheets.filter((s) => !s.inKra && s.found) ?? [];
  const problems = report?.problemCount ?? 0;

  return (
    <div className="space-y-4">
      {!done && (
        <label
          onDragOver={(e) => { e.preventDefault(); if (!dragging) setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
          className={`card flex cursor-pointer flex-col items-center gap-2 border-2 border-dashed px-4 py-8 text-center focus-within:ring-2 focus-within:ring-brand hover:border-brand hover:bg-brand-50/40 ${dragging ? "border-brand bg-brand-50/60" : "border-gray-300"} ${busy ? "pointer-events-none opacity-60" : ""}`}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand"><Icon name="upload" className="h-6 w-6" /></span>
          <span className="font-semibold text-gray-900">{dragging ? "Drop the file here" : file ? file.name : "Choose your KRA Excel file"}</span>
          <span className="text-xs text-gray-500">{busy === "check" ? "Checking…" : file ? "Tap to choose a different file, or drop one here" : ".xlsx, up to 5 MB. Tap to choose, or drop it here. Nothing is saved until you confirm."}</span>
          <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={pick} className="sr-only" />
        </label>
      )}

      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {report && (
        <section className="card overflow-hidden" role="status" aria-live="polite" aria-busy={Boolean(busy)}>
          <div className={`border-b px-4 py-3 ${done ? "border-emerald-100 bg-emerald-50" : problems ? "border-red-100 bg-red-50/50" : "border-gray-100"}`}>
            <h2 className="font-semibold">
              {done
                ? `✓ Imported ${plural(report.imported, "row")}`
                : problems
                  ? `${plural(problems, "row")} to fix before importing`
                  : report.ready ? `${plural(report.ready, "new row")} ready to import` : "Nothing new to import"}
            </h2>
            <p className="text-xs text-gray-600">
              {done
                ? "They're in your sheets now, and each one is in its edit history."
                : problems
                  ? `Nothing is imported until every row is OK. Fix the rows below in Excel, save the file, then choose it again here.${report.ready ? ` ${plural(report.ready, "other row")} ${report.ready === 1 ? "is" : "are"} ready.` : ""}`
                  : "Check the list, then confirm below."}
            </p>
          </div>

          {done && report.missing?.length > 0 && (
            <div className="space-y-1 border-b border-red-100 bg-red-50 px-4 py-2.5">
              {report.missing.map((m) => (
                <Link key={m.kind} href={`/entries/${m.kind}?missing=1`} className="flex items-center gap-1.5 text-sm font-medium text-red-700 hover:underline">
                  <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-red-600" />
                  <span>{plural(m.count, "imported row")} {m.count === 1 ? "is" : "are"} missing details for your TL ({m.label}) →</span>
                </Link>
              ))}
            </div>
          )}

          {report.skipped?.length > 0 && (
            <p className="border-b border-amber-100 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              <b>Skipped tabs:</b> {report.skipped.map((n) => `“${n}”`).join(", ")}. Their names aren&apos;t a KRA form, so nothing in them is imported.
              Rename a tab to a form name (for example “Work Logs”), or copy its rows into the <a href="/api/import/template" download className="font-medium underline">template</a>.
            </p>
          )}

          <ul className="divide-y divide-gray-100">
            {report.sheets.map((s) => (
              <li key={s.sheet} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-gray-900">{s.label} <span className="font-normal text-gray-400">· sheet “{s.sheet}”</span></p>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {!s.inKra ? <span className="pill tone-muted">Not in your KRA · skipped</span> : s.headerMissing ? <span className="pill tone-bad">Header row not found · skipped</span> : (
                      <>
                        {(done ? s.imported : s.ready) > 0 && <span className="pill tone-ok">{done ? s.imported : s.ready} {done ? "imported" : "new"}</span>}
                        {s.duplicate > 0 && <span className="pill tone-muted">{s.duplicate} already here</span>}
                        {s.changed > 0 && <span className="pill tone-muted">{s.changed} already here (changed in the app)</span>}
                        {s.repeated > 0 && <span className="pill tone-muted">{s.repeated} repeated in this file</span>}
                        {s.otherYear > 0 && <span className="pill tone-warn">{s.otherYear} outside KRA {report.year}</span>}
                        {s.problemCount > 0 && <span className="pill tone-bad">{s.problemCount} need fixing</span>}
                        {s.found === 0 && <span className="pill tone-muted">empty</span>}
                      </>
                    )}
                  </div>
                </div>
                {s.headerMissing && s.inKra && <p className="mt-1.5 text-xs text-red-700">Couldn&apos;t find the header row in the first 30 rows. It needs column names like Project, Description and Start date.</p>}
                {s.problems.length > 0 && (
                  <details open={!done} className="mt-2 rounded-lg bg-red-50/60 px-3 py-2 text-xs text-red-800">
                    <summary className="cursor-pointer font-medium">Rows to fix in Excel</summary>
                    <ul className="mt-1.5 space-y-1">
                      {s.problems.map((p) => <li key={p.row}><b>Row {p.row}:</b> {p.messages.join(" · ")}</li>)}
                      {s.problemCount > s.problems.length && <li>…and {s.problemCount - s.problems.length} more</li>}
                    </ul>
                  </details>
                )}
                {s.notes?.length > 0 && (
                  <details className="mt-2 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-700">
                    <summary className="cursor-pointer font-medium">Rows left out ({s.noteCount})</summary>
                    <ul className="mt-1.5 space-y-1">
                      {s.notes.map((n) => <li key={n.row}><b>Row {n.row}:</b> {n.text}</li>)}
                      {s.noteCount > s.notes.length && <li>…and {s.noteCount - s.notes.length} more</li>}
                    </ul>
                  </details>
                )}
                {s.unknown.length > 0 && <p className="mt-1.5 text-xs text-gray-500">Columns not recognised (left out): {s.unknown.join(", ")}</p>}
              </li>
            ))}
          </ul>
          {notInKra.length > 0 && !done && <p className="border-t border-gray-100 px-4 py-2 text-xs text-gray-500">Sheets not in your KRA are skipped. Add those KPI points in My KRA first if you need them.</p>}
          {busy === "import" && <p className="border-t border-gray-100 px-4 py-2 text-xs text-gray-600">Importing… big files can take up to a minute. Keep this tab open.</p>}
          <div className="flex flex-wrap gap-2 border-t border-gray-100 px-4 py-3">
            {done ? (
              <>
                <Link href="/entries" className="btn-primary">Open my entries</Link>
                <button type="button" onClick={reset} className="btn-secondary">Import another file</button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => send(file, true)} disabled={Boolean(busy) || !report.ready || problems > 0} className="btn-primary">
                  {busy === "import" ? "Importing…" : problems ? "Fix the rows first" : `Import ${plural(report.ready, "row")}`}
                </button>
                <button type="button" onClick={() => send(file, false)} disabled={Boolean(busy) || !file} className="btn-secondary">
                  {busy === "check" ? "Checking…" : "Check again"}
                </button>
                <button type="button" onClick={reset} disabled={Boolean(busy)} className="btn-secondary">Cancel</button>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
