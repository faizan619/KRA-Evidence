"use client";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FORMS, LIMITS, MAX_YEAR, MIN_YEAR, formatDate, isHttpUrl, kraYearOf, kraYearRange, sheetColumns, validateEntry, worklogTiming } from "@/lib/forms";
import { toneFor } from "@/lib/tones";
import { entryGaps } from "@/lib/gaps";
import { normalizeDate } from "@/lib/excelImport";
import { useCsrf } from "./Csrf";
import Icon from "./Icon";

// Fixed language so sorting is identical on the server and in every browser.
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const colLetter = (i) => (i < 26 ? LETTERS[i] : LETTERS[Math.floor(i / 26) - 1] + LETTERS[i % 26]);
const px = (c) => Math.min(Math.round(c.width * 7.5), 320);
const ON_TIME_FILL = { "On time": "bg-[#e2f0d9]", Late: "bg-[#f8d7da]", Overdue: "bg-[#f8d7da]" };
const GAP_FILL = "bg-[#fef2f2]"; // pale red: missing for your TL
const IDLE_SAVE_MS = 1500; // save this long after the last keystroke
const AUTO_KEYS = new Set(["_planned", "_taken", "_ontime"]);
const withCurrent = (options, current) => (current && !options.includes(current) ? [...options, current] : options);
const firstError = (body) => (body?.errors && Object.values(body.errors)[0]) || body?.error || "Could not save.";
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Moves keyboard focus to a grid cell (after an editor closes, or arrow keys).
function focusCell(id, key) {
  setTimeout(() => document.querySelector(`[data-cell="${id}:${key}"]`)?.focus(), 0);
}
const cellOf = (el) => {
  const [id, ...key] = el.dataset.cell.split(":");
  return { id: Number(id), key: key.join(":") };
};
// Text copied from Excel or this grid: rows by line, cells by tab.
const parseClip = (text) => {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  return lines.map((l) => l.split("\t"));
};

// One form shown like its tab in the KRA Excel sheet: same columns (incl. the
// grey auto columns), frozen navy header, row numbers, gridlines.
// Click (or Enter/F2 on) a cell to edit it; the change is saved when you click
// outside, press Enter, or stop typing for a moment, and a toast confirms it
// with an Undo. The ⋯ next to a row number opens Open / Duplicate / History /
// Delete. Drag (or Shift+click / Shift+arrows) to select a block of cells:
// Ctrl+D fills the top value down, Ctrl+V pastes into every selected cell,
// Ctrl+C copies, like Excel. `today` comes from the server so the first
// render matches.
//   total    all rows of this form this KRA year (rows may be capped)
//   outside  [{ year, count, last }] rows of this form dated in other KRA years
//   inKra    false when the form was removed from the KRA (rows kept, no new rows)
export default function SheetGrid({ kind, rows, total = rows.length, types, today, initialMissing = false, outside = [], inKra = true }) {
  const form = FORMS[kind];
  const router = useRouter();
  const csrf = useCsrf();
  const cols = useMemo(() => sheetColumns(kind), [kind]);
  const year = kraYearOf(today);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [missingOnly, setMissingOnly] = useState(initialMissing);
  const [sort, setSort] = useState({ key: form.dateField, dir: 1 }); // like the Excel: oldest at the top
  const [edits, setEdits] = useState({}); // rowId -> fields changed here (shown until the server refresh arrives)
  const [seenRows, setSeenRows] = useState(rows);
  const [editing, setEditingState] = useState(null); // { id, key, value, original, start, n, error }
  const [saving, setSaving] = useState([]); // `${id}:${key}` of saves in flight
  const [removed, setRemoved] = useState(() => new Set()); // deleted here, waiting for the refresh
  const [menu, setMenu] = useState(null); // { id, n, top, left }
  const [toasts, setToasts] = useState([]);
  const editRef = useRef(null);
  const inputRef = useRef(null);
  const timer = useRef(null);
  const cancelled = useRef(false);
  const toastSeq = useRef(0);
  const queues = useRef({}); // rowId -> last save promise (saves of one row go one after another)
  const pending = useRef({}); // rowId -> patches not answered yet
  const dragging = useRef(false);
  const [sel, setSel] = useState(null); // { a, b }: corner cells { id, key } of the selected block

  // Fresh rows from the server: drop the local overlay, except rows still saving.
  if (seenRows !== rows) {
    setSeenRows(rows);
    setEdits((e) => {
      const next = {};
      for (const id of Object.keys(e)) if (saving.some((s) => s.startsWith(`${id}:`))) next[id] = e[id];
      return next;
    });
  }

  const setEditing = (next) => {
    editRef.current = typeof next === "function" ? next(editRef.current) : next;
    setEditingState(editRef.current);
  };

  const liveRows = removed.size ? rows.filter((r) => !removed.has(r.id)) : rows;
  const dataOf = (row) => (edits[row.id] ? { ...row.data, ...edits[row.id] } : row.data);
  const valueOf = (row, key, data = dataOf(row)) => {
    if (AUTO_KEYS.has(key)) {
      const t = worklogTiming(data, today);
      return key === "_planned" ? t.planned ?? "" : key === "_taken" ? t.taken ?? "" : t.onTime;
    }
    return data[key] ?? "";
  };
  const labelOf = (key) => form.fields.find((f) => f.key === key)?.label ?? key;

  // Filter and sort on the saved values, so a row doesn't jump while you type.
  // Search looks at what the cells show (e.g. "Dec", "Late"), and empty cells
  // always sort last.
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const shown = (r) =>
      cols
        .map((c) => {
          const v = String(valueOf(r, c.key, r.data));
          return c.type === "date" ? `${v} ${formatDate(v, { year: true })}` : v;
        })
        .join(" ")
        .toLowerCase();
    const list = liveRows.filter(
      (r) => (!type || r.data[form.typeField] === type) && (!missingOnly || entryGaps(kind, r.data).length > 0) && (!q || shown(r).includes(q))
    );
    return [...list].sort((a, b) => {
      const va = String(valueOf(a, sort.key, a.data));
      const vb = String(valueOf(b, sort.key, b.data));
      if (!va !== !vb) return va ? -1 : 1;
      return collator.compare(va, vb) * sort.dir || (a.id - b.id) * sort.dir;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveRows, search, type, sort, missingOnly]);

  // actions: [{ label, run } | { label, href }]
  function toast(tone, text, actions = []) {
    const id = ++toastSeq.current;
    setToasts((list) => [...list.slice(-2), { id, tone, text, actions }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), actions.length ? 7000 : tone === "bad" ? 5000 : 2500);
  }
  const closeToast = (id) => setToasts((list) => list.filter((t) => t.id !== id));

  const optionsFor = (c, row) => (c.key === form.typeField ? withCurrent(types, row.data[c.key]) : withCurrent(c.field?.options ?? [], row.data[c.key]));

  // The first problem with this change, checked with the same rules as the form.
  function problemFor(row, patch) {
    const check = validateEntry(kind, { ...dataOf(row), ...patch }, form.typeField ? withCurrent(types, row.data[form.typeField]) : null);
    const problem = Object.entries(check.errors).find(([k]) => k in patch) ?? (check.ok ? null : Object.entries(check.errors)[0]);
    return problem ? `${labelOf(problem[0])}: ${problem[1]}` : null;
  }

  // Saves a change of one row. Saves of the same row are sent one after the
  // other; the server's reply (the saved data) replaces what is shown. If it
  // fails, every changed cell goes back to its old value.
  function save(row, n, patch, { label, undo = false, moved = null, quiet = false, refresh = true } = {}) {
    const id = row.id;
    const before = dataOf(row);
    const back = Object.fromEntries(Object.keys(patch).map((k) => [k, before[k] ?? ""]));
    const tag = `${id}:${Object.keys(patch)[0]}`;
    setEdits((e) => ({ ...e, [id]: { ...(e[id] ?? {}), ...patch } }));
    setSaving((s) => [...s, tag]);
    pending.current[id] = [...(pending.current[id] ?? []), patch];

    const send = async () => {
      try {
        const response = await fetch(`/api/entries/${id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json", "x-csrf-token": csrf },
          body: JSON.stringify({ data: patch, partial: true }),
        });
        return { body: await response.json().catch(() => ({ error: `Could not save (${response.status}).` })) };
      } catch {
        return { offline: true };
      }
    };
    const job = (queues.current[id] ?? Promise.resolve()).then(send);
    queues.current[id] = job;
    return job.then(({ body, offline }) => {
      pending.current[id] = (pending.current[id] ?? []).filter((p) => p !== patch);
      const later = Object.assign({}, ...pending.current[id]); // newer changes still on their way
      if (body?.ok) {
        setEdits((e) => ({ ...e, [id]: { ...(e[id] ?? {}), ...(body.data ?? patch), ...later } }));
        const alsoEnd = patch.actual_end && label !== labelOf("actual_end") ? " and Actual end date" : "";
        if (quiet) { /* the caller reports */ }
        else if (undo) toast("ok", `Undone · row ${n}`);
        else if (body.unchanged) toast("ok", `No change · row ${n}`);
        else {
          const actions = [{ label: "Undo", run: () => save(row, n, back, { label, undo: true }) }];
          if (moved) actions.push({ label: "Open", href: `/entries/${kind}/${id}` });
          toast("ok", moved ? `Moved to KRA year ${moved}: it has left this sheet` : `Updated ${label}${alsoEnd} · row ${n}`, actions);
        }
      } else {
        setEdits((e) => ({ ...e, [id]: { ...(e[id] ?? {}), ...back, ...later } }));
        if (!quiet) toast("bad", offline ? "No network: the change was not saved." : `Row ${n}: ${firstError(body)}. Not saved.`);
      }
      setSaving((s) => {
        const i = s.indexOf(tag);
        return i < 0 ? s : [...s.slice(0, i), ...s.slice(i + 1)];
      });
      if (refresh) router.refresh();
      return body?.ok ? null : offline ? "no network" : firstError(body);
    });
  }

  // Sends one changed cell. Returns { error } when it can't be saved (the
  // caller keeps the editor open with the text), else null.
  // idle = saved by the typing pause: an invalid value then just waits.
  function commit(cell, { idle = false, undo = false } = {}) {
    if (!cell || cell.value === cell.original) return null;
    const row = liveRows.find((r) => r.id === cell.id);
    if (!row) return null;
    const patch = { [cell.key]: cell.value };
    if (kind === "worklog" && cell.key === form.statusField && cell.value === "Completed" && !dataOf(row).actual_end) patch.actual_end = today;

    const problem = problemFor(row, patch);
    if (problem) return idle ? null : { error: problem };
    const target = cell.key === form.dateField && cell.value ? kraYearOf(cell.value) : year;
    const moved = target !== year ? target : null;
    if (moved) {
      if (idle) return null; // ask when you leave the cell, not while typing
      if (!undo && !confirm(`This date belongs to KRA year ${moved}, so the row will leave this ${year} sheet. Save it anyway?`)) return { cancelled: true };
    }

    save(row, cell.n, patch, { label: cols.find((c) => c.key === cell.key)?.label ?? labelOf(cell.key), undo, moved });
    // The editor (if still open) now compares against what was just sent.
    if (editRef.current?.id === cell.id && editRef.current.key === cell.key) setEditing((ed) => ed && { ...ed, original: cell.value, error: null });
    return null;
  }

  // Leaving the cell: save and close. An invalid value keeps the editor open
  // with your text and the reason. Returns false while the editor stays open.
  function finish() {
    clearTimeout(timer.current);
    const cell = editRef.current;
    if (!cell) return true;
    if (cancelled.current) {
      cancelled.current = false;
      setEditing(null);
      return true;
    }
    const result = commit(cell);
    if (result?.error) {
      setEditing({ ...cell, error: `${result.error}. Fix it, or press Esc to undo.` });
      setTimeout(() => inputRef.current?.focus(), 0);
      return false;
    }
    setEditing(null);
    return true;
  }

  function startEdit(row, c, n) {
    if (AUTO_KEYS.has(c.key) || c.key === form.statusField) return;
    if (editRef.current?.id === row.id && editRef.current.key === c.key) return;
    if (!finish()) return; // saves the cell you were on (or stays there if it's invalid)
    const value = String(dataOf(row)[c.key] ?? "");
    cancelled.current = false;
    setEditing({ id: row.id, key: c.key, value, original: value, start: value, n, error: null });
  }

  function change(value) {
    setEditing((ed) => ed && { ...ed, value });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => commit(editRef.current, { idle: true }), IDLE_SAVE_MS);
  }

  function onKey(e) {
    const cell = editRef.current;
    if (e.key === "Escape") {
      e.preventDefault();
      clearTimeout(timer.current);
      cancelled.current = true;
      setEditing(null);
      // The typing pause already saved part of it: put the old value back.
      if (cell && cell.original !== cell.start) commit({ ...cell, value: cell.start }, { undo: true });
      if (cell) focusCell(cell.id, cell.key);
    } else if (e.key === "Enter" && (e.target.tagName !== "TEXTAREA" || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (finish() && cell) focusCell(cell.id, cell.key);
    }
  }

  // Arrow keys move between cells; Enter or F2 edits (like Excel).
  function onCellKey(e, row, c, n) {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      if (c.key === form.statusField) e.currentTarget.querySelector("select")?.focus();
      else startEdit(row, c, n);
      return;
    }
    if (e.shiftKey && e.key.startsWith("Arrow")) {
      e.preventDefault();
      const a = sel?.a ?? { id: row.id, key: c.key };
      const end = sel?.b ?? a;
      const i = Math.max(0, Math.min(visible.length - 1, (rowAt.get(end.id) ?? 0) + (e.key === "ArrowDown") - (e.key === "ArrowUp")));
      const j = Math.max(0, Math.min(cols.length - 1, colAt(end.key) + (e.key === "ArrowRight") - (e.key === "ArrowLeft")));
      setSel({ a, b: { id: visible[i].id, key: cols[j].key } });
      return;
    }
    const td = e.currentTarget;
    const tr = td.parentElement;
    const at = [...tr.children].indexOf(td);
    const next =
      e.key === "ArrowLeft" ? td.previousElementSibling
      : e.key === "ArrowRight" ? td.nextElementSibling
      : e.key === "ArrowUp" ? tr.previousElementSibling?.children[at]
      : e.key === "ArrowDown" ? tr.nextElementSibling?.children[at]
      : null;
    if (next?.dataset?.cell) {
      e.preventDefault();
      next.focus();
      const cell = cellOf(next);
      setSel({ a: cell, b: cell });
    }
  }

  // The selected block as row/column positions in what is shown, or null.
  const rowAt = new Map(visible.map((r, i) => [r.id, i]));
  const colAt = (key) => cols.findIndex((c) => c.key === key);
  const rect = (() => {
    if (!sel) return null;
    const r1 = rowAt.get(sel.a.id), r2 = rowAt.get(sel.b.id), c1 = colAt(sel.a.key), c2 = colAt(sel.b.key);
    if (r1 === undefined || r2 === undefined || c1 < 0 || c2 < 0) return null;
    return { top: Math.min(r1, r2), bottom: Math.max(r1, r2), left: Math.min(c1, c2), right: Math.max(c1, c2) };
  })();
  const selCount = rect ? (rect.bottom - rect.top + 1) * (rect.right - rect.left + 1) : 0;
  const multi = selCount > 1;
  const inSel = (i, j) => multi && i >= rect.top && i <= rect.bottom && j >= rect.left && j <= rect.right;

  // A pasted value made to fit the column (dates as yyyy-mm-dd, list values
  // spelled like the list).
  function fit(c, row, value) {
    const v = String(value ?? "").trim();
    if (c.type === "date") return v ? normalizeDate(v) : "";
    if (c.type === "select") {
      const low = v.toLowerCase();
      return optionsFor(c, row).find((o) => o.toLowerCase() === low) ?? v;
    }
    return v;
  }

  // Saves many cells at once (fill down, paste): one patch per row, checked
  // with the same rules first, then one message with one Undo for all of it.
  // cells: [{ i, j, value }] positions in `visible` / `cols` (undo passes
  // { row, n, j, value }: the rows may have moved since).
  async function applyCells(cells, verb, { undo = false } = {}) {
    const byRow = new Map();
    for (const { i, j, value, ...given } of cells) {
      const row = given.row ?? visible[i], c = cols[j];
      if (!row || !c || AUTO_KEYS.has(c.key)) continue;
      const v = undo ? value : fit(c, row, value);
      if (!undo && v === String(dataOf(row)[c.key] ?? "")) continue;
      const entry = byRow.get(row.id) ?? { row, n: given.n ?? i + 2, patch: {} };
      entry.patch[c.key] = v;
      byRow.set(row.id, entry);
    }
    const jobs = [];
    const problems = [];
    let moves = 0;
    for (const job of byRow.values()) {
      const { row, patch } = job;
      if (!undo && kind === "worklog" && patch[form.statusField] === "Completed" && !dataOf(row).actual_end) patch.actual_end = today;
      const problem = problemFor(row, patch);
      if (problem) { problems.push(`row ${job.n}: ${problem}`); continue; }
      const d = patch[form.dateField];
      if (d && kraYearOf(d) !== year) moves++;
      jobs.push(job);
    }
    if (!jobs.length) {
      toast(problems.length ? "bad" : "ok", problems.length ? `Nothing ${verb}. ${problems[0]}${problems.length > 1 ? ` (+${problems.length - 1} more)` : ""}` : "Nothing to change: those cells already have that value.");
      return;
    }
    if (moves && !confirm(`${plural(moves, "row")} will get a date in another KRA year and leave this ${year} sheet. Go ahead?`)) return;

    const labels = [...new Set(jobs.flatMap((j) => Object.keys(j.patch)))].filter((k) => k !== "actual_end" || jobs.every((j) => !j.patch[form.statusField]));
    const what = labels.length === 1 ? (cols.find((c) => c.key === labels[0])?.label ?? labelOf(labels[0])) : "cells";
    const backs = jobs.map(({ row, n, patch }) => {
      const before = dataOf(row);
      return { row, n, back: Object.fromEntries(Object.keys(patch).map((k) => [k, String(before[k] ?? "")])) };
    });
    const results = await Promise.all(jobs.map(({ row, n, patch }) => save(row, n, patch, { label: what, quiet: true, refresh: false })));
    router.refresh();
    const failed = results.map((r, k) => r && `row ${jobs[k].n}: ${r}`).filter(Boolean);
    const done = jobs.length - failed.length;
    const skipped = [...problems, ...failed];
    const undoCells = backs.filter((_, k) => !results[k]).flatMap(({ row, n, back }) => Object.entries(back).map(([key, value]) => ({ row, n, j: colAt(key), value })).filter((x) => x.j >= 0));
    if (done) {
      toast(skipped.length ? "bad" : "ok",
        undo ? `Undone · ${plural(done, "row")}` : `${verb[0].toUpperCase()}${verb.slice(1)} ${what} in ${plural(done, "row")}${skipped.length ? ` · ${skipped.length} not saved (${skipped[0]})` : ""}`,
        undo ? [] : [{ label: "Undo", run: () => applyCells(undoCells, "restored", { undo: true }) }]);
    } else {
      toast("bad", `Nothing ${verb}. ${skipped[0]}${skipped.length > 1 ? ` (+${skipped.length - 1} more)` : ""}`);
    }
  }

  // Ctrl+D: the top cell of each selected column goes into the cells below it.
  function fillDown() {
    if (!rect || rect.bottom === rect.top) {
      toast("ok", "Select the cell with the value and the cells below it (drag, or Shift+click), then press Ctrl+D.");
      return;
    }
    const cells = [];
    for (let j = rect.left; j <= rect.right; j++) {
      if (AUTO_KEYS.has(cols[j].key)) continue;
      const value = String(dataOf(visible[rect.top])[cols[j].key] ?? "");
      for (let i = rect.top + 1; i <= rect.bottom; i++) cells.push({ i, j, value });
    }
    applyCells(cells, "filled");
  }

  // Ctrl+V: one copied value goes into every selected cell; a block copied
  // from Excel goes in from the top-left selected cell.
  function pasteText(text) {
    if (!rect) return;
    let grid = parseClip(text);
    const height = rect.bottom - rect.top + 1;
    // Text with line breaks but no tabs is one value, unless it matches the
    // selected rows one per line.
    if (!text.includes("\t") && grid.length > 1 && grid.length !== height) grid = [[text.trim()]];
    const cells = [];
    if (grid.length === 1 && grid[0].length === 1) {
      for (let i = rect.top; i <= rect.bottom; i++) for (let j = rect.left; j <= rect.right; j++) cells.push({ i, j, value: grid[0][0] });
    } else {
      grid.forEach((line, di) => line.forEach((value, dj) => {
        const i = rect.top + di, j = rect.left + dj;
        if (i < visible.length && j < cols.length) cells.push({ i, j, value });
      }));
    }
    applyCells(cells, "pasted");
  }

  function copyText() {
    if (!rect) return "";
    const lines = [];
    for (let i = rect.top; i <= rect.bottom; i++) {
      const line = [];
      for (let j = rect.left; j <= rect.right; j++) line.push(String(valueOf(visible[i], cols[j].key)).replace(/[\t\n]+/g, " "));
      lines.push(line.join("\t"));
    }
    return lines.join("\n");
  }

  const typingIn = (e) => editRef.current || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  function onGridKey(e) {
    if (typingIn(e)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
      e.preventDefault();
      fillDown();
    } else if (e.key === "Escape" && sel) {
      setSel(null);
    }
  }
  function onGridPaste(e) {
    if (typingIn(e) || !rect) return;
    e.preventDefault();
    pasteText(e.clipboardData.getData("text/plain"));
  }
  function onGridCopy(e) {
    if (typingIn(e) || !rect || window.getSelection()?.toString()) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", copyText());
  }

  // Mouse: press on a cell and drag to select; Shift+click extends.
  function onCellDown(e, row, c) {
    if (e.button !== 0 || e.target.closest("a,select,button,input,textarea")) return;
    const cell = { id: row.id, key: c.key };
    const from = sel?.a ?? (editRef.current && { id: editRef.current.id, key: editRef.current.key });
    if (e.shiftKey && from) {
      e.preventDefault();
      if (!finish()) return;
      setSel({ a: from, b: cell });
      focusCell(from.id, from.key);
      return;
    }
    setSel({ a: cell, b: cell });
    dragging.current = true;
    window.addEventListener("mouseup", () => { dragging.current = false; }, { once: true });
  }
  function onCellEnter(row, c) {
    if (!dragging.current) return;
    if (editRef.current && !finish()) return;
    setSel((s) => s && { a: s.a, b: { id: row.id, key: c.key } });
    window.getSelection()?.removeAllRanges();
  }

  async function removeRow(row, n) {
    setMenu(null);
    if (!confirm(`Delete row ${n}? This can't be undone after you leave the page.`)) return;
    const data = dataOf(row);
    setRemoved((s) => new Set(s).add(row.id));
    try {
      const response = await fetch(`/api/entries/${row.id}`, { method: "DELETE", headers: { "x-csrf-token": csrf } });
      const body = await response.json().catch(() => ({}));
      if (!body.ok) throw new Error(body.error ?? "Could not delete.");
      toast("ok", `Deleted row ${n}`, [{ label: "Undo", run: () => restoreRow(data) }]);
      router.refresh();
    } catch (e) {
      setRemoved((s) => {
        const next = new Set(s);
        next.delete(row.id);
        return next;
      });
      toast("bad", e.message === "Failed to fetch" ? "No network: the row was not deleted." : `Row ${n}: ${e.message}`);
    }
  }

  // Undo a delete: saves the same data again as a new row.
  async function restoreRow(data) {
    try {
      const response = await fetch("/api/entries", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({ kind, data }),
      });
      const body = await response.json().catch(() => ({}));
      if (!body.ok) throw new Error(firstError(body));
      toast("ok", "Row brought back (its edit history starts again)");
      router.refresh();
    } catch (e) {
      toast("bad", e.message === "Failed to fetch" ? "No network: the row was not brought back." : `Couldn't bring it back: ${e.message}`);
    }
  }

  function openMenu(e, row, n) {
    const rect = e.currentTarget.getBoundingClientRect();
    setMenu(menu?.id === row.id ? null : { id: row.id, n, top: Math.min(rect.bottom + 2, window.innerHeight - 190), left: rect.left });
  }

  const EDIT_CLS = "w-full rounded-sm border-2 border-[#217346] bg-white px-1 py-0.5 text-xs text-gray-900 outline-none";
  const stop = (e) => e.stopPropagation();
  const editor = (row, c) => {
    const common = { ref: inputRef, autoFocus: true, value: editing.value, onBlur: finish, onKeyDown: onKey, onClick: stop, "aria-label": c.label, "aria-invalid": Boolean(editing.error) };
    if (c.type === "select") {
      return (
        <select {...common} className={EDIT_CLS} onChange={(e) => { setEditing((ed) => ed && { ...ed, value: e.target.value }); e.currentTarget.blur(); }}>
          {!c.field.required && <option value="">—</option>}
          {optionsFor(c, row).map((o) => <option key={o}>{o}</option>)}
        </select>
      );
    }
    if (c.type === "textarea") {
      return <textarea {...common} rows={4} maxLength={LIMITS.textarea} onChange={(e) => change(e.target.value)} className={`${EDIT_CLS} resize-y`} />;
    }
    const date = c.type === "date";
    return (
      <input {...common} className={EDIT_CLS} type={date ? "date" : "text"} min={date ? `${MIN_YEAR}-01-01` : undefined} max={date ? `${MAX_YEAR}-12-31` : undefined}
        maxLength={date ? undefined : LIMITS[c.type]} inputMode={c.type === "link" ? "url" : undefined} onChange={(e) => change(e.target.value)} />
    );
  };

  const display = (row, c, n) => {
    const v = valueOf(row, c.key);
    if (c.key === form.statusField) {
      return (
        <select
          value={v}
          disabled={saving.includes(`${row.id}:${c.key}`)}
          onChange={(e) => {
            if (!finish()) return;
            const result = commit({ id: row.id, key: c.key, value: e.target.value, original: v, n });
            if (result?.error) toast("bad", `Row ${n}, ${result.error}. Not saved.`);
          }}
          onClick={stop}
          className={`w-full cursor-pointer rounded border-0 bg-transparent py-0 pr-6 pl-1 text-xs font-medium ${toneFor(v)}`}
          aria-label={`Change status, row ${n}`}
        >
          {!v && <option value="">—</option>}
          {withCurrent(c.field.options, v).map((o) => <option key={o}>{o}</option>)}
        </select>
      );
    }
    if (c.type === "date") return formatDate(v, { year: true });
    if (c.type === "link" && v) {
      return isHttpUrl(v) ? (
        <a href={v} target="_blank" rel="noopener noreferrer" onClick={stop} className="text-[#0563c1] underline" title={`${v}\n(click the cell around the link to edit)`}>{v.replace(/^https?:\/\//, "")}</a>
      ) : (
        <span title={v}>{v}</span>
      );
    }
    if (c.type === "textarea") return <span className="line-clamp-3" title={v}>{v}</span>;
    return v;
  };

  const gapsOf = new Map(liveRows.map((r) => [r.id, entryGaps(kind, dataOf(r))]));
  const gapRows = liveRows.filter((r) => gapsOf.get(r.id).length > 0).length;
  const filtering = Boolean(search.trim() || type || missingOnly);
  const hiddenGaps = filtering ? gapRows - visible.filter((r) => gapsOf.get(r.id).length > 0).length : 0;
  const capped = total > rows.length;
  const range = kraYearRange(year);
  const outsideCount = outside.reduce((n, o) => n + o.count, 0);
  const showAllMissing = () => { setSearch(""); setType(""); setMissingOnly(true); };
  const menuRow = menu && liveRows.find((r) => r.id === menu.id);

  return (
    <div>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-white px-3 py-2">
        {inKra && <Link href={`/entries/${kind}/new`} className="btn-primary px-3 py-1.5 text-xs"><Icon name="plus" className="h-4 w-4" /> New row</Link>}
        <label className="relative min-w-40 flex-1">
          <span className="sr-only">Search</span>
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search this sheet…" className="field py-1.5 pl-8 text-sm" />
        </label>
        {types.length > 1 && (
          <select value={type} onChange={(e) => setType(e.target.value)} className="field w-auto py-1.5 text-sm" aria-label="Filter by type">
            <option value="">All types</option>
            {types.map((t) => <option key={t}>{t}</option>)}
          </select>
        )}
        {(gapRows > 0 || missingOnly) && (
          <button
            type="button"
            aria-pressed={missingOnly}
            onClick={() => setMissingOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium text-red-800 ${missingOnly ? "border-red-500 bg-red-100" : "border-red-300 bg-red-50 hover:bg-red-100"}`}
            title="Rows your TL can't validate yet"
          >
            <span className="h-2 w-2 rounded-full bg-red-600" /> Missing details · {gapRows}
          </button>
        )}
        <a href="/api/export" className="btn-secondary px-3 py-1.5 text-xs"><Icon name="download" className="h-4 w-4" /> Excel</a>
      </div>

      {/* Notes: rows not in this sheet */}
      {!inKra && (
        <p className="border-b border-gray-200 bg-[#fff2cc] px-3 py-1.5 text-xs text-gray-800">This form is no longer part of your KRA. Its rows are kept here and in the Excel file, but you can&apos;t add new ones.</p>
      )}
      {capped && (
        <p className="border-b border-gray-200 bg-[#fff2cc] px-3 py-1.5 text-xs text-gray-800">
          Showing the newest {rows.length} of {total} rows. <a href="/api/export" className="font-medium text-[#0563c1] underline">Download Excel</a> for all of them (counts here cover these rows only).
        </p>
      )}
      {outsideCount > 0 && (
        <p className="border-b border-gray-200 bg-gray-50 px-3 py-1.5 text-xs text-gray-700">
          This sheet shows KRA year {year} ({formatDate(range.from, { year: true })} – {formatDate(range.to, { year: true })}). {plural(outsideCount, "more row")} {outsideCount === 1 ? "is" : "are"} dated in another year:{" "}
          {outside.map((o, i) => (
            <span key={o.year}>
              {i > 0 && ", "}
              <Link href={`/calendar?m=${o.last.slice(0, 7)}`} className="font-medium text-[#0563c1] underline">KRA {o.year} ({o.count})</Link>
            </span>
          ))}{" "}
          (opens the calendar).
        </p>
      )}

      {/* Grid */}
      <div className="max-h-[calc(100dvh-19rem)] overflow-auto bg-white md:max-h-[calc(100dvh-14rem)]" onKeyDown={onGridKey} onPaste={onGridPaste} onCopy={onGridCopy}>
        <table role="grid" aria-label={`${form.label} sheet`} aria-rowcount={visible.length + 1} className="border-separate border-spacing-0 text-xs text-gray-900" style={{ minWidth: "100%" }}>
          <thead>
            {/* Column letters, like Excel */}
            <tr aria-hidden="true">
              <th className="sticky top-0 left-0 z-30 h-5 w-14 min-w-14 border-r border-b border-gray-300 bg-[#e6e6e6]" />
              {cols.map((c, i) => (
                <th key={c.key} className={`sticky top-0 z-20 h-5 border-r border-b border-gray-300 text-center text-[10px] font-normal ${editing?.key === c.key ? "bg-[#d3e3d8] text-[#217346]" : "bg-[#e6e6e6] text-gray-500"} ${c.key === form.titleField ? "md:left-14 md:z-[25]" : ""}`}>{colLetter(i)}</th>
              ))}
            </tr>
            {/* Header row (row 1 of the sheet) */}
            <tr>
              <th className="sticky top-5 left-0 z-30 border-r border-b border-gray-300 bg-[#e6e6e6] text-center text-[10px] font-normal text-gray-500"><span className="sr-only">Row</span>1</th>
              {cols.map((c) => {
                const sorted = sort.key === c.key;
                return (
                  <th
                    key={c.key}
                    aria-sort={sorted ? (sort.dir > 0 ? "ascending" : "descending") : "none"}
                    style={{ width: px(c), minWidth: px(c), maxWidth: px(c) }}
                    className={`sticky top-5 z-20 border-r border-b border-[#d9d9d9] bg-[#1f3864] p-0 align-middle ${c.key === form.titleField ? "md:left-14 md:z-[25]" : ""}`}
                  >
                    <button
                      type="button"
                      onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? -s.dir : 1 }))}
                      className="flex min-h-10 w-full items-center justify-center gap-1 px-2 py-1.5 text-center text-[11px] leading-tight font-bold text-white sm:min-h-9"
                      title="Sort by this column"
                    >
                      {c.label}
                      <span aria-hidden="true" className={`text-[9px] ${sorted ? "text-white" : "text-white/30"}`}>{sorted && sort.dir < 0 ? "▼" : "▲"}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, i) => {
              const n = i + 2;
              const rowActive = editing?.id === row.id;
              const gaps = Object.fromEntries(gapsOf.get(row.id).map((g) => [g.key, g]));
              return (
                <tr key={row.id} className="group">
                  <th className={`sticky left-0 z-10 border-r border-b border-gray-300 p-0 text-[10px] font-normal ${rowActive ? "bg-[#d3e3d8] text-[#217346]" : "bg-[#f0f0f0] text-gray-500"}`}>
                    <div className="flex items-stretch">
                      <Link href={`/entries/${kind}/${row.id}`} className="flex min-h-9 flex-1 items-center justify-center pl-1 hover:underline sm:min-h-0 sm:py-1.5" title="Open the full form for this row">{n}</Link>
                      <button
                        type="button"
                        onClick={(e) => openMenu(e, row, n)}
                        aria-haspopup="menu"
                        aria-expanded={menu?.id === row.id}
                        aria-label={`Row ${n} actions`}
                        className="w-5 shrink-0 rounded text-sm leading-none text-gray-500 hover:bg-gray-300 hover:text-gray-900"
                      >
                        ⋯
                      </button>
                    </div>
                  </th>
                  {cols.map((c, j) => {
                    const isEditing = rowActive && editing.key === c.key;
                    const picked = !isEditing && inSel(i, j);
                    const auto = AUTO_KEYS.has(c.key);
                    const isSaving = saving.includes(`${row.id}:${c.key}`);
                    const gap = !isEditing && gaps[c.key];
                    const sticky = c.key === form.titleField ? "md:sticky md:left-14 md:z-[5]" : "";
                    return (
                      <td
                        key={c.key}
                        data-cell={`${row.id}:${c.key}`}
                        tabIndex={auto || c.key === form.statusField ? -1 : 0}
                        onMouseDown={(e) => onCellDown(e, row, c)}
                        onMouseEnter={() => onCellEnter(row, c)}
                        onClick={(e) => { if (!e.shiftKey && !multi) startEdit(row, c, n); }}
                        aria-selected={picked || undefined}
                        onKeyDown={(e) => onCellKey(e, row, c, n)}
                        style={{ width: px(c), minWidth: px(c), maxWidth: px(c) }}
                        title={auto ? "Worked out automatically" : gap ? `Your TL needs this: ${gap.why}` : undefined}
                        className={`relative border-r border-b border-[#e1e1e1] align-top break-words focus:outline-2 focus:-outline-offset-2 focus:outline-[#217346] ${sticky} ${isEditing ? "p-0" : "px-1.5 py-1"} ${
                          picked
                            ? `cursor-cell bg-[#cfe0f3] ${auto ? "text-center" : ""}`
                          : auto
                            ? `${(c.key === "_ontime" && ON_TIME_FILL[valueOf(row, c.key)]) || "bg-[#f2f2f2]"} cursor-default text-center`
                            : gap
                              ? `cursor-cell ${GAP_FILL}`
                              : `cursor-cell ${rowActive ? "bg-[#f3f8f4]" : `group-hover:bg-[#f7f9fc] ${sticky ? "bg-white" : ""}`}`
                        } ${isSaving ? "opacity-60" : ""}`}
                      >
                        {gap && <span aria-hidden="true" className="absolute top-0 right-0 border-t-[7px] border-l-[7px] border-t-red-600 border-l-transparent" />}
                        {gap && <span className="sr-only">Missing for your TL: {gap.label}.</span>}
                        {isEditing ? (
                          <>
                            {editor(row, c)}
                            {editing.error && <p role="alert" className="bg-red-50 px-1 py-0.5 text-[11px] text-red-700">{editing.error}</p>}
                          </>
                        ) : (
                          <div className="min-h-4">{display(row, c, n)}</div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {/* Empty row to add, like the next blank Excel row */}
            <tr>
              <th className="sticky left-0 z-10 border-r border-b border-gray-300 bg-[#f0f0f0] py-1.5 text-center text-[10px] font-normal text-gray-400">{visible.length + 2}</th>
              <td colSpan={cols.length} className="border-b border-[#e1e1e1] px-1.5 py-1">
                {inKra && (
                  <Link href={`/entries/${kind}/new`} className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline">
                    <Icon name="plus" className="h-3.5 w-3.5" /> {liveRows.length ? "Add a row" : `Add your first ${form.singular.toLowerCase()}`}
                  </Link>
                )}
                {filtering && visible.length === 0 && <span className="ml-3 text-gray-500">No rows match. <button type="button" onClick={() => { setSearch(""); setType(""); setMissingOnly(false); }} className="font-medium text-brand hover:underline">Clear filters</button></span>}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Status bar, like Excel's */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-gray-200 bg-[#f3f3f3] px-3 py-1.5 text-[11px] text-gray-600">
        <span>
          {saving.length ? "Saving…" : filtering ? `${visible.length} of ${liveRows.length} rows` : plural(liveRows.length, "row")}
          {!saving.length && gapRows > 0 && <span className="text-red-700"> · {gapRows} missing details for your TL (red corner)</span>}
          {hiddenGaps > 0 && (
            <> · <button type="button" onClick={showAllMissing} className="font-medium text-red-700 underline">{hiddenGaps} more missing outside this filter</button></>
          )}
          <span className="text-gray-500"> · KRA {year}</span>
        </span>
        {multi ? (
          <span className="hidden items-center gap-2 sm:inline-flex">
            {selCount} cells selected · Ctrl+D fills down · Ctrl+V pastes into all
            <button type="button" onClick={fillDown} disabled={rect.bottom === rect.top} className="rounded border border-gray-300 bg-white px-2 py-0.5 font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50">Fill down</button>
            <button type="button" onClick={() => setSel(null)} className="text-gray-500 underline">Clear</button>
          </span>
        ) : (
          <span className="hidden sm:inline">Click a cell to edit · drag or Shift+click to select cells, then Ctrl+D to fill down · ⋯ for row actions</span>
        )}
        <span className="sm:hidden">Tap a cell to edit · tap the row number for the full form</span>
      </div>

      {/* Row menu */}
      {menu && menuRow && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenu(null)} />
          <div
            role="menu"
            aria-label={`Row ${menu.n} actions`}
            onKeyDown={(e) => e.key === "Escape" && setMenu(null)}
            style={{ top: menu.top, left: menu.left }}
            className="fixed z-50 w-48 overflow-hidden rounded-md border border-gray-200 bg-white py-1 text-sm text-gray-800 shadow-lg"
          >
            <Link role="menuitem" autoFocus href={`/entries/${kind}/${menu.id}`} className="flex items-center gap-2 px-3 py-2 hover:bg-gray-100 focus:bg-gray-100 focus:outline-none"><Icon name="list" className="h-4 w-4" /> Open</Link>
            {inKra && <Link role="menuitem" href={`/entries/${kind}/new?from=${menu.id}`} className="flex items-center gap-2 px-3 py-2 hover:bg-gray-100 focus:bg-gray-100 focus:outline-none"><Icon name="copy" className="h-4 w-4" /> Duplicate</Link>}
            <Link role="menuitem" href={`/entries/${kind}/${menu.id}#history`} className="flex items-center gap-2 px-3 py-2 hover:bg-gray-100 focus:bg-gray-100 focus:outline-none"><Icon name="history" className="h-4 w-4" /> History</Link>
            <button role="menuitem" type="button" onClick={() => removeRow(menuRow, menu.n)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-red-700 hover:bg-red-50 focus:bg-red-50 focus:outline-none"><Icon name="trash" className="h-4 w-4" /> Delete</button>
          </div>
        </>
      )}

      {/* Toasts */}
      <div className="pointer-events-none fixed top-4 right-4 left-4 z-50 flex flex-col items-end gap-2 sm:left-auto" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} role={t.tone === "bad" ? "alert" : "status"} className={`pointer-events-auto flex max-w-md items-center gap-2 rounded-md px-4 py-2.5 text-sm font-medium shadow-lg ${t.tone === "bad" ? "bg-red-600 text-white" : "bg-gray-900 text-white"}`}>
            <span aria-hidden="true">{t.tone === "bad" ? "⚠" : "✓"}</span>
            <span>{t.text}</span>
            {t.actions.map((a) =>
              a.href ? (
                <Link key={a.label} href={a.href} className="ml-1 rounded px-1.5 font-semibold text-emerald-300 underline">{a.label}</Link>
              ) : (
                <button key={a.label} type="button" onClick={() => { closeToast(t.id); a.run(); }} className="ml-1 rounded px-1.5 font-semibold text-emerald-300 underline">{a.label}</button>
              )
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
