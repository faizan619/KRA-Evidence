"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FORMS, LIMITS, MIN_YEAR, MAX_YEAR, formatDate, isRealDate, kraYearOf, todayIso, worklogTiming, validateEntry } from "@/lib/forms";
import { draftKey as draftKeyFor, fixKey as fixKeyFor, queueEntry, sendEntry } from "@/lib/outbox";
import { toneFor } from "@/lib/tones";
import { entryGaps } from "@/lib/gaps";
import { useCsrf, useUserId } from "./Csrf";
import Icon from "./Icon";

const DAY = 86400000;
const yesterdayIso = () => new Date(Date.parse(`${todayIso()}T00:00:00Z`) - DAY).toISOString().slice(0, 10);
const PROOF_HELP = "A link, mail subject or file name your TL can check.";
const DATE_MIN = `${MIN_YEAR}-01-01`;
const DATE_MAX = `${MAX_YEAR}-12-31`;

function initialValues(form, initial, keep = {}) {
  if (initial) return { ...initial };
  const values = {};
  for (const field of form.fields) {
    if (field.defaultToday) values[field.key] = todayIso();
    else if (field.default) values[field.key] = field.default;
  }
  return { ...values, ...keep };
}

const sameValues = (form, a, b) => form.fields.every((f) => (a?.[f.key] ?? "") === (b?.[f.key] ?? ""));

// Add / edit form for any of the six forms. New entries keep a draft on the
// phone while typing; if the network is down on Save, the entry is queued and
// sent later. "Save & add another" keeps the project and stays on the form.
function focusField(key) {
  let el = document.getElementById(`f-${key}`);
  if (!el) {
    // Choice buttons: focus the chosen one (or the first).
    const group = document.querySelector(`[data-field="${CSS.escape(key)}"]`);
    el = group?.querySelector('[aria-checked="true"]') ?? group?.querySelector('[role="radio"]') ?? document.getElementById(`f-${key}-label`);
  }
  el?.scrollIntoView({ behavior: "smooth", block: "center" });
  el?.focus?.({ preventScroll: true });
}

// copied = a new entry pre-filled from another one ("Duplicate"): it skips the
// saved draft. fix = field to jump to on open (from "Fill in" on the dashboard).
// year = the current KRA year (from the server), for the "other KRA year" hint.
// defaultDate = main date for a new entry (e.g. from the calendar's "+").
// prefilled = a new entry started from a link with ?title= (a WorkMate task):
// like copied, it skips the saved draft.
// doneHref = where to go after saving (default: the form's sheet).
export default function EntryForm({
  kind, types, projects = [], initial = null, entryId = null, cancelHref, cancelLabel = "Cancel", copied = false, prefilled = false, fix = null,
  year = null, defaultDate = null, doneHref = null, sheetHref = null,
}) {
  const form = FORMS[kind];
  const sheet = sheetHref ?? `/entries/${kind}`;
  const router = useRouter();
  const csrf = useCsrf();
  const userId = useUserId();
  const draftKey = draftKeyFor(userId, kind);
  const dateKeep = defaultDate ? { [form.dateField]: defaultDate } : {};
  const [values, setValues] = useState(() => initialValues(form, initial, dateKeep));
  // The saved data this edit started from: sent as `base`, so a save can't
  // silently undo changes made meanwhile in the sheet or another tab.
  const [base, setBase] = useState(initial);
  const [conflict, setConflict] = useState(null);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [showMore, setShowMore] = useState(() =>
    Boolean(initial && form.fields.some((f) => !isMain(form, f) && (initial[f.key] || f.key === fix || (entryId && entryGaps(kind, initial).some((g) => g.key === f.key)))))
  );
  const [hadGaps] = useState(() => Boolean(entryId && initial && entryGaps(kind, initial).length));
  const restored = useRef(false);
  const topRef = useRef(null);

  // Restore an unsent draft (new entries), or the changes of an offline edit
  // the user chose to fix from "Waiting to be sent". Runs after hydration, so
  // the server HTML and the first browser render always match.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    if (entryId) {
      try {
        const key = fixKeyFor(userId, entryId);
        const queued = JSON.parse(sessionStorage.getItem(key) || "null");
        sessionStorage.removeItem(key);
        if (queued && typeof queued === "object") {
          // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from sessionStorage after mount
          setValues((v) => ({ ...v, ...queued }));
          setShowMore(true);
          setMessage({ tone: "info", text: "We put back the changes you made offline. Check them and Save." });
        }
      } catch {}
      return;
    }
    if (copied || prefilled) return;
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey) || "null");
      const fresh = initialValues(form, null);
      if (draft && Object.keys(draft).some((key) => draft[key] && draft[key] !== fresh[key])) {
        const keepDate = defaultDate ? { [form.dateField]: defaultDate } : {};
        setValues((v) => ({ ...v, ...draft, ...keepDate }));
        setDraftRestored(true);
      }
    } catch {}
  }, [draftKey, entryId, form, copied, prefilled, userId, defaultDate]);

  // Opened from "Fill in": go straight to the missing field.
  useEffect(() => {
    if (fix) requestAnimationFrame(() => focusField(fix));
  }, [fix]);

  useEffect(() => {
    if (!entryId && restored.current) localStorage.setItem(draftKey, JSON.stringify(values));
  }, [values, draftKey, entryId]);

  // Edits aren't kept as drafts: warn before leaving with unsaved changes.
  const dirty = Boolean(entryId) && !sameValues(form, values, base);
  useEffect(() => {
    if (!dirty || saving) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving]);

  const set = (key, value) => {
    setValues((v) => {
      const next = { ...v, [key]: value };
      // Marking a work log Completed fills today's date as the actual end.
      if (kind === "worklog" && key === "status" && value === "Completed" && !v.actual_end) next.actual_end = todayIso();
      return next;
    });
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function startFresh() {
    localStorage.removeItem(draftKey);
    setValues(initialValues(form, null, dateKeep));
    setErrors({});
    setDraftRestored(false);
  }

  // TL check, live while you type (only for saved entries: a new one is still being written).
  const gaps = useMemo(() => (entryId ? entryGaps(kind, values) : []), [entryId, kind, values]);
  const gapFor = Object.fromEntries(gaps.map((g) => [g.key, g]));
  function jumpTo(key) {
    if (moreFields.some((f) => f.key === key)) setShowMore(true);
    setTimeout(() => focusField(key), 60); // after "More details" has opened
  }

  const timing = useMemo(() => (kind === "worklog" ? worklogTiming(values) : null), [kind, values]);
  const mainFields = form.fields.filter((f) => isMain(form, f));
  const moreFields = form.fields.filter((f) => !isMain(form, f));
  const filledMore = moreFields.filter((f) => values[f.key] && values[f.key] !== f.default).length;

  function showErrors(errs) {
    setErrors(errs);
    const keys = Object.keys(errs).filter((key) => errs[key]);
    if (moreFields.some((f) => keys.includes(f.key))) setShowMore(true);
    const first = form.fields.find((f) => keys.includes(f.key));
    setMessage({ tone: "bad", text: keys.length === 1 ? "Please fix the highlighted field." : `Please fix the ${keys.length} highlighted fields.` });
    if (first) requestAnimationFrame(() => focusField(first.key));
  }

  function submit(event) {
    event.preventDefault();
    save({ another: event.nativeEvent?.submitter?.value === "another" });
  }

  // overwrite = save even though the entry changed elsewhere (sent without base).
  async function save({ another = false, overwrite = false } = {}) {
    setMessage(null);
    const check = validateEntry(kind, values, form.typeField ? withCurrent(types, initial?.[form.typeField]) : null);
    if (!check.ok) return showErrors(check.errors);

    setSaving(true);
    const item = { kind, data: check.data, entryId, base: entryId && !overwrite ? base : null };
    const resetForNext = () => {
      localStorage.removeItem(draftKey);
      setValues(initialValues(form, null, { ...(values.project ? { project: values.project } : {}), ...dateKeep }));
      setErrors({});
      setDraftRestored(false);
      topRef.current?.scrollIntoView({ behavior: "smooth" });
    };
    try {
      const result = navigator.onLine ? await sendEntry(item, csrf) : null;
      if (result === null) throw new TypeError("offline");
      if (!result.ok) {
        setSaving(false);
        if (result.conflict) {
          setConflict({ current: result.current ?? null });
          setMessage({ tone: "bad", text: "This entry was changed somewhere else (for example in the sheet or another tab) since you opened it. Nothing was saved yet." });
          topRef.current?.scrollIntoView({ behavior: "smooth" });
          return;
        }
        if (result.errors && Object.keys(result.errors).filter((k) => k !== "_").length) return showErrors(result.errors);
        return setMessage({ tone: "bad", text: result.error ?? "Could not save." });
      }
      setConflict(null);
      if (entryId && result.unchanged) {
        setSaving(false);
        setMessage({ tone: "info", text: "No changes to save." });
        return;
      }
      if (another) {
        resetForNext();
        setMessage({ tone: "ok", text: result.duplicate ? "✓ That one was already saved. Add the next one." : "✓ Saved. Add the next one." });
        setSaving(false);
        router.refresh();
        return;
      }
      if (!entryId) localStorage.removeItem(draftKey);
      if (entryId) setBase(result.data ?? check.data); // no "unsaved changes" warning while leaving
      router.push(doneHref ?? (sheet === `/entries/${kind}` ? `${sheet}?saved=1` : sheet));
      router.refresh();
    } catch {
      queueEntry(userId, item);
      setSaving(false);
      if (entryId) {
        setMessage({ tone: "info", text: "No network: your changes are saved on this phone and will be sent when you're back online." });
        return;
      }
      resetForNext();
      setMessage({ tone: "info", text: "No network: saved on this phone. It will be sent automatically when you're back online." });
    }
  }

  // Conflict: take the saved version (your edits are dropped) or keep yours.
  function takeSaved() {
    const current = conflict?.current;
    if (!current) return window.location.reload();
    setValues(initialValues(form, current));
    setBase(current);
    setConflict(null);
    setErrors({});
    setMessage({ tone: "info", text: "Loaded the latest saved version." });
  }

  async function remove() {
    if (!confirm("Delete this entry? This can't be undone.")) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/entries/${entryId}`, { method: "DELETE", headers: { "x-csrf-token": csrf } });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "Could not delete.");
      setBase(values);
      router.push(sheet);
      router.refresh();
    } catch (error) {
      setMessage({ tone: "bad", text: error.message || "Could not delete (are you online?)." });
      setSaving(false);
    }
  }

  // Under the main date: this date counts for another KRA year.
  const yearHint = (field, value) => {
    if (!year || field.key !== form.dateField || !isRealDate(value) || kraYearOf(value) === year) return null;
    return `This date is in KRA year ${kraYearOf(value)}, so it won't show in this year's (${year}) sheets or dashboard.`;
  };

  const renderField = (field) => (
    <Field
      key={field.key}
      field={field}
      help={field.help ?? (form.proofFields.includes(field.key) ? PROOF_HELP : null)}
      need={gapFor[field.key]?.why}
      hint={field.type === "date" ? yearHint(field, values[field.key]) : null}
      value={values[field.key] ?? ""}
      error={errors[field.key]}
      options={field.key === form.typeField ? withCurrent(types, initial?.[field.key]) : field.options}
      projects={projects}
      onChange={(v) => set(field.key, v)}
    />
  );

  const tones = { bad: "bg-red-50 text-red-700", ok: "bg-emerald-50 text-emerald-800", info: "bg-blue-50 text-blue-800" };
  const conflictRows = conflict?.current
    ? form.fields
        .filter((f) => (conflict.current[f.key] ?? "") !== (values[f.key] ?? ""))
        .map((f) => ({ field: f, saved: conflict.current[f.key] ?? "", mine: values[f.key] ?? "" }))
    : [];
  const show = (field, v) => (v === "" ? "empty" : field.type === "date" ? formatDate(v, { year: true }) : v.length > 80 ? `${v.slice(0, 80)}…` : v);

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div ref={topRef} className="scroll-mt-4" />
      {draftRestored && (
        <p className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span>We kept what you typed last time.</span>
          <button type="button" onClick={startFresh} className="font-medium underline">Start fresh</button>
        </p>
      )}
      {message && <p role="status" className={`rounded-xl px-3 py-2 text-sm ${tones[message.tone]}`}>{message.text}</p>}
      {conflict && (
        <div className="rounded-xl border border-red-200 bg-white px-3 py-3 text-sm" role="alert">
          <p className="font-medium text-gray-900">What is saved now:</p>
          {conflictRows.length > 0 ? (
            <ul className="mt-1.5 space-y-1">
              {conflictRows.map(({ field, saved, mine }) => (
                <li key={field.key} className="break-words text-gray-700">
                  <span className="font-medium">{field.label}:</span> saved <b>{show(field, saved)}</b>, yours <b>{show(field, mine)}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-gray-600">{conflict.current ? "The saved values now match yours." : "Reload to see the latest values."}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={takeSaved} className="btn-secondary px-3 py-2 text-sm" disabled={saving}>
              {conflict.current ? "Use the saved version" : "Reload"}
            </button>
            <button type="button" onClick={() => save({ overwrite: true })} className="btn-danger px-3 py-2 text-sm" disabled={saving}>
              Keep mine and overwrite
            </button>
          </div>
        </div>
      )}
      {copied && <p className="rounded-xl bg-blue-50 px-3 py-2 text-sm text-blue-800">Copied from an earlier entry. Dates, status and proof are reset: check them and Save.</p>}
      {prefilled && <p className="rounded-xl bg-blue-50 px-3 py-2 text-sm text-blue-800">Started from your WorkMate task. Add the details and Save.</p>}
      {gaps.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900">
          <p className="font-medium">Your TL still needs {gaps.length === 1 ? "this" : `these ${gaps.length}`} to validate it:</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {gaps.map((g) => (
              <button type="button" key={g.key} onClick={() => jumpTo(g.key)} title={g.why} aria-label={`Fill in ${g.label}: ${g.why}`} className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-red-800 ring-1 ring-red-300 hover:bg-red-100">
                ＋ {g.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {hadGaps && gaps.length === 0 && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">✓ Everything your TL needs is filled in. Save to finish.</p>}

      <div className="card space-y-5 p-4 md:p-6">
        <div className="grid gap-5 md:grid-cols-2">{mainFields.map(renderField)}</div>

        {timing && (values.expected_end || values.actual_end) && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-gray-50 px-3 py-2 text-xs">
            {timing.planned != null && <span className="text-gray-600">Planned <b>{timing.planned}</b> working day{timing.planned === 1 ? "" : "s"}</span>}
            {timing.taken != null && <span className="text-gray-600">· Took <b>{timing.taken}</b></span>}
            {timing.onTime && <span className={`pill ${toneFor(timing.onTime)}`}>{timing.onTime}</span>}
          </div>
        )}
        <p className="text-xs text-gray-400"><span className="text-red-500">*</span> required. Everything else is optional.</p>
      </div>

      {moreFields.length > 0 && (
        <div className="card overflow-hidden">
          <button type="button" onClick={() => setShowMore((v) => !v)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left md:px-6" aria-expanded={showMore}>
            <span>
              <span className="block text-sm font-semibold text-gray-800">More details <span className="font-normal text-gray-400">(optional)</span></span>
              {!showMore && <span className="block text-xs text-gray-500">{moreFields.map((f) => f.label).slice(0, 3).join(", ")}{moreFields.length > 3 ? "…" : ""}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-2 text-sm text-gray-400">
              {filledMore > 0 && <span className="pill tone-info">{filledMore} filled</span>}
              <span className={`transition ${showMore ? "rotate-90" : ""}`}>›</span>
            </span>
          </button>
          {showMore && <div className="grid gap-5 border-t border-gray-100 p-4 md:grid-cols-2 md:p-6">{moreFields.map(renderField)}</div>}
        </div>
      )}

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-2xl bg-[#f5f7fb]/90 py-1 backdrop-blur md:static md:bg-transparent md:p-0">
        <button name="action" value="save" className="btn-primary flex-1 py-3 shadow-lg shadow-brand/20 md:flex-none md:px-8 md:shadow-none" disabled={saving}>
          {saving ? "Saving…" : entryId ? "Save changes" : "Save"}
        </button>
        {!entryId && (
          <button name="action" value="another" className="btn-secondary flex-1 py-3 md:flex-none" disabled={saving}>
            Save &amp; add another
          </button>
        )}
        {cancelHref && <Link href={cancelHref} className="inline-flex items-center px-3 py-3 text-sm font-medium text-gray-500 hover:text-gray-800">{cancelLabel}</Link>}
        {dirty && !saving && <span className="text-xs text-amber-700">Unsaved changes</span>}
      </div>

      {entryId && (
        <div className="flex justify-end border-t border-gray-200 pt-4">
          <button type="button" onClick={remove} disabled={saving} className="btn-danger bg-white px-3 py-2 text-sm">
            <Icon name="trash" /> Delete entry
          </button>
        </div>
      )}
    </form>
  );
}

// Proof is shown with the main fields: KPI coverage depends on it.
const isMain = (form, field) => field.main || form.proofFields.includes(field.key);
const withCurrent = (options, current) => (current && !options.includes(current) ? [...options, current] : options);

function Field({ field, help, need, hint, value, error, options, projects, onChange }) {
  const id = `f-${field.key}`;
  const max = LIMITS[field.type];
  const showCount = field.type === "textarea" && max && value.length >= max * 0.8;
  const cls = `field ${error ? "field-error" : need ? "border-amber-400 bg-amber-50/40 ring-2 ring-amber-200" : ""}`;
  const helpShown = !error && (need || help);
  // Only point at hints that are actually on the page.
  const describedBy = [helpShown && `${id}-help`, hint && `${id}-hint`, showCount && `${id}-count`, error && `${id}-err`].filter(Boolean).join(" ") || undefined;
  const common = { id, name: field.key, value, "aria-invalid": Boolean(error), "aria-describedby": describedBy };
  let input;
  if (field.type === "select") {
    if (options.length <= 4) {
      // One tab stop for the group; arrow keys move between the choices.
      const current = options.indexOf(value);
      const onKeyDown = (event) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const next = options[(Math.max(current, 0) + step + options.length) % options.length];
        onChange(next);
        const buttons = event.currentTarget.querySelectorAll('[role="radio"]');
        buttons[options.indexOf(next)]?.focus();
      };
      input = (
        <div className="flex flex-wrap gap-2" role="radiogroup" data-field={field.key} aria-labelledby={`${id}-label`} aria-describedby={describedBy} aria-invalid={Boolean(error)} onKeyDown={onKeyDown}>
          {options.map((option, i) => (
            <button
              type="button"
              key={option}
              role="radio"
              aria-checked={value === option}
              tabIndex={value === option || (current === -1 && i === 0) ? 0 : -1}
              onClick={() => onChange(value === option && !field.required ? "" : option)}
              className={`rounded-full border px-3.5 py-2 text-sm transition ${value === option ? "border-brand bg-brand text-white" : error ? "border-red-300 bg-white text-gray-700" : "border-gray-300 bg-white text-gray-700 hover:border-gray-400"}`}
            >
              {option}
            </button>
          ))}
        </div>
      );
    } else {
      input = (
        <select {...common} onChange={(e) => onChange(e.target.value)} className={cls}>
          <option value="">Choose…</option>
          {options.map((o) => <option key={o}>{o}</option>)}
        </select>
      );
    }
  } else if (field.type === "textarea") {
    input = <textarea {...common} rows={3} maxLength={max} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} className={`${cls} resize-y`} />;
  } else if (field.type === "date") {
    input = (
      <>
        <input {...common} type="date" min={DATE_MIN} max={DATE_MAX} onChange={(e) => onChange(e.target.value)} className={cls} />
        <div className="mt-1.5 flex gap-1.5">
          <button type="button" onClick={() => onChange(todayIso())} className="rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-200">Today</button>
          {field.defaultToday && <button type="button" onClick={() => onChange(yesterdayIso())} className="rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-200">Yesterday</button>}
          {!field.required && value && <button type="button" onClick={() => onChange("")} className="rounded-full px-2.5 py-1 text-xs text-gray-500 hover:bg-gray-100">Clear</button>}
        </div>
      </>
    );
  } else if (field.type === "project") {
    input = (
      <>
        <input {...common} list={`${id}-list`} maxLength={max} autoComplete="off" onChange={(e) => onChange(e.target.value)} className={cls} placeholder="e.g. POP-API" />
        <datalist id={`${id}-list`}>{projects.map((p) => <option key={p} value={p} />)}</datalist>
        {projects.length > 0 && !value && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {projects.slice(0, 4).map((p) => (
              <button type="button" key={p} onClick={() => onChange(p)} className="rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-200">{p}</button>
            ))}
          </div>
        )}
      </>
    );
  } else {
    input = <input {...common} maxLength={max} inputMode={field.type === "link" ? "url" : undefined} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} className={cls} />;
  }
  const wide = field.type === "textarea" || (field.type === "select" && options.length > 2);
  return (
    <div className={wide ? "md:col-span-2" : ""}>
      <label id={`${id}-label`} htmlFor={field.type === "select" && options.length <= 4 ? undefined : id} className="label">
        {field.label} {field.required && <span className="text-red-500">*</span>}
      </label>
      {input}
      {showCount && <p id={`${id}-count`} className={`mt-1 text-right text-xs ${value.length >= max ? "font-medium text-red-600" : "text-gray-500"}`}>{value.length}/{max}</p>}
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-blue-700">{hint}</p>}
      {need && !error && <p id={`${id}-help`} className="mt-1 text-xs font-medium text-amber-700">Your TL needs this: {need}</p>}
      {help && !error && !need && <p id={`${id}-help`} className="mt-1 text-xs text-gray-500">{help}</p>}
      {error && <p id={`${id}-err`} className="mt-1 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}
