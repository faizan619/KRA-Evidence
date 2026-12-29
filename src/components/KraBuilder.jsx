"use client";
import { useActionState, useMemo, useState } from "react";
import { CsrfField } from "./Csrf";
import Icon from "./Icon";
import { FORMS, FORM_KEYS, allowedForms, allowedTypes } from "@/lib/forms";
import { RULES, evidenceText } from "@/lib/coverage";
import { KRA_LIMITS, LIBRARY, LIBRARY_BY_KEY, evidenceOf, parseKraText } from "@/lib/kpiLibrary";

// Keys double as element ids, so the first render must give the same keys on
// the server and in the browser: they come from positions. The counter is only
// used from click handlers (browser only), never while rendering on the server.
let seq = 0;
const k = () => `n${++seq}`;
const withKeys = (sections, prefix = "i") =>
  sections.map((s, i) => ({ ...s, _k: `${prefix}${i}`, weight: s.weight ?? 0, points: (s.points ?? []).map((p, pi) => ({ ...p, _k: `${prefix}${i}-${pi}` })) }));
const GROUPS = [...new Set(LIBRARY.map((p) => p.group))];
const typeOptions = (formKey) => {
  const form = FORMS[formKey];
  return form?.typeField ? form.fields.find((f) => f.key === form.typeField).options : [];
};
const needsForm = (p) => !p.lib_key && p.rule !== "accepted" && !p.form_key;

function LibraryOptions() {
  return GROUPS.map((g) => (
    <optgroup key={g} label={g}>
      {LIBRARY.filter((l) => l.group === g).map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
    </optgroup>
  ));
}

// Builds a KRA from the KPI point library: start from a ready-made KRA, paste
// from Excel, or pick points. Points show as a simple list; tap one to edit it.
// self: a person's own KRA (false = an admin editing someone else's).
// entryCounts: this year's entries per form, to warn before removing a form that has entries.
export default function KraBuilder({ initial, presets = [], action, hidden = {}, mode = "personal", startOpen = false, self = true, entryCounts = {} }) {
  const [state, formAction, pending] = useActionState(action, null);
  const [name, setName] = useState(initial.name ?? "");
  const [description, setDescription] = useState(initial.description ?? "");
  const [sections, setSections] = useState(() => withKeys(initial.sections ?? []));
  const [starting, setStarting] = useState(startOpen || (initial.sections ?? []).length === 0);
  const [openKey, setOpenKey] = useState(null);
  const [paste, setPaste] = useState("");
  const [note, setNote] = useState(null);

  const points = useMemo(() => sections.flatMap((s) => s.points), [sections]);
  const forms = allowedForms(points);
  const totalWeight = sections.reduce((a, s) => a + (Number(s.weight) || 0), 0);
  const L = KRA_LIMITS;
  const preset = mode === "preset";
  const words = preset
    ? { kra: "This preset", logIn: "People on it log in", excel: "Their Excel gets", save: "Save preset" }
    : self
      ? { kra: "Your KRA", logIn: "You'll log in", excel: "Your Excel gets", save: "Save my KRA" }
      : { kra: "Their KRA", logIn: "They'll log in", excel: "Their Excel gets", save: "Save their KRA" };

  // Forms that had entries this year and are no longer in the KRA: their
  // entries drop out of the sheets and the Excel file (they are not deleted).
  const initialForms = allowedForms((initial.sections ?? []).flatMap((s) => s.points ?? []));
  const dropped = initialForms.filter((f) => !forms.includes(f) && entryCounts[f] > 0);
  const droppedText = dropped.map((f) => `${entryCounts[f]} ${FORMS[f].label} ${entryCounts[f] === 1 ? "entry" : "entries"}`).join(", ");

  // Things to fix before saving, each pointing at the item to open.
  const cut = (t) => `${t.slice(0, 40)}${t.length > 40 ? "…" : ""}`;
  const problems = [];
  if (sections.length > L.sections) problems.push({ text: `Too many KRAs: ${sections.length} of at most ${L.sections}`, key: null });
  if (points.length > L.points) problems.push({ text: `Too many KPI points: ${points.length} of at most ${L.points}`, key: null });
  for (const s of sections) {
    const w = Number(s.weight);
    if (!s.name.trim()) problems.push({ text: "A KRA has no name", key: s.points[0]?._k ?? null });
    else if (s.name.trim().length > L.sectionName) problems.push({ text: `The KRA name "${cut(s.name)}" is too long (max ${L.sectionName})`, key: s.points[0]?._k ?? null });
    if (!Number.isInteger(w) || w < 0 || w > 100) problems.push({ text: `Weight of "${cut(s.name || "a KRA")}" must be a whole number 0–100`, key: s.points[0]?._k ?? null });
    if (s.points.length === 0) problems.push({ text: `"${cut(s.name || "A KRA")}" has no KPI points`, key: null });
    if (s.points.length > L.pointsPerSection) problems.push({ text: `"${cut(s.name || "A KRA")}" has more than ${L.pointsPerSection} points`, key: null });
    for (const p of s.points) {
      if (!p.text.trim()) problems.push({ text: "A KPI point has no text", key: p._k });
      else if (p.text.trim().length > L.text) problems.push({ text: `"${cut(p.text)}" is too long (${p.text.trim().length} of max ${L.text} characters)`, key: p._k });
      else if (needsForm(p)) problems.push({ text: `Choose how to prove "${cut(p.text)}"`, key: p._k });
    }
  }

  const setSection = (i, patch) => setSections((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const setPoint = (i, pi, patch) =>
    setSections((list) => list.map((s, j) => (j === i ? { ...s, points: s.points.map((p, q) => (q === pi ? { ...p, ...patch } : p)) } : s)));
  const move = (list, from, to) => {
    const copy = [...list];
    const [item] = copy.splice(from, 1);
    copy.splice(to, 0, item);
    return copy;
  };

  // Scales the weights so they add up to 100 (spread evenly when all are 0).
  function makeTotal100() {
    if (!sections.length) return;
    const raw = sections.map((s) => Math.max(0, Number(s.weight) || 0));
    const sum = raw.reduce((a, b) => a + b, 0);
    const next = sum > 0 ? raw.map((w) => Math.round((w * 100) / sum)) : raw.map(() => Math.floor(100 / raw.length));
    const diff = 100 - next.reduce((a, b) => a + b, 0);
    const biggest = next.indexOf(Math.max(...next));
    next[biggest] += diff; // rounding leftovers go to the biggest KRA
    setSections(sections.map((s, i) => ({ ...s, weight: next[i] })));
  }

  const replaceAll = (next, message) => {
    if (points.length && !confirm("Replace your current KRA with this one?")) return false;
    setSections(withKeys(next, `r${++seq}-`));
    setStarting(false);
    setOpenKey(null);
    setNote(message);
    return true;
  };

  function readPaste() {
    const parsed = parseKraText(paste);
    if (!parsed.length || !parsed.some((s) => s.points.length)) {
      setNote({ tone: "bad", text: "Couldn't find KRA rows. Copy the whole table from Excel (KRA, KPI and Weightage columns) and paste it here." });
      return;
    }
    const count = parsed.reduce((a, s) => a + s.points.length, 0);
    const custom = parsed.reduce((a, s) => a + s.points.filter((p) => !p.lib_key).length, 0);
    const tooBig = parsed.length > L.sections || count > L.points;
    replaceAll(parsed, {
      tone: custom || tooBig ? "warn" : "ok",
      text: `Found ${parsed.length} KRAs and ${count} KPI points.${tooBig ? ` A KRA can have at most ${L.sections} KRAs and ${L.points} points, so remove some before saving.` : ""}${custom ? ` ${custom} need you to choose how they're proved (marked in yellow).` : " All matched."} Check them, then save.`,
    });
  }

  function loadPreset(preset) {
    replaceAll(
      preset.sections.map((s) => ({ ...s, id: null, points: s.points.map((p) => ({ ...p, id: null })) })),
      { tone: "ok", text: `Loaded "${preset.name}". Change anything that's different in your KRA, then save.` }
    );
  }

  function chooseEvidence(i, pi, value, point) {
    if (value === "__custom") setPoint(i, pi, { lib_key: null, form_key: point.form_key ?? null, types: point.types ?? null, rule: point.rule === "accepted" ? "count" : point.rule });
    else if (value === "__accepted") setPoint(i, pi, { lib_key: null, form_key: null, types: null, rule: "accepted", target: null });
    else setPoint(i, pi, { ...evidenceOf(value), target: point.target ?? (value === "ideas" ? 1 : null) });
  }

  function addPoint(i, key) {
    if (!key) return;
    const s = sections[i];
    const point = key === "__custom"
      ? { _k: k(), id: null, text: "", lib_key: null, form_key: null, types: null, rule: "count", target: null }
      : { _k: k(), id: null, text: LIBRARY_BY_KEY[key].text, ...evidenceOf(key), target: key === "ideas" ? 1 : null };
    setSection(i, { points: [...s.points, point] });
    if (key === "__custom") setOpenKey(point._k);
  }

  function addSection() {
    setSections([...sections, { _k: k(), id: null, name: "", weight: 0, points: [] }]);
  }

  function showProblem(key) {
    if (!key) return;
    setOpenKey(key);
    requestAnimationFrame(() => document.getElementById(key)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  const payload = JSON.stringify({
    name: mode === "personal" ? name || "My KRA" : name,
    description,
    sections: sections.map(({ id, name: n, weight, points: ps }) => ({
      id, name: n, weight: Number(weight) || 0,
      points: ps.map(({ id: pid, text, lib_key, form_key, types, rule, target }) => ({ id: pid, text, lib_key, form_key, types, rule, target })),
    })),
  });

  const saveLabel = pending ? "Saving…" : words.save;
  const messages = (
    <>
      {state?.error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state?.message && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.message}</p>}
    </>
  );

  function confirmDropped(e) {
    if (dropped.length && !confirm(`${self ? "You have" : "They have"} ${droppedText} this year. That form is no longer in the KRA, so ${dropped.length === 1 ? "it" : "they"} will no longer count towards the KRA. The entries are kept and still show in a "not in KRA" sheet tab and in the Excel file. Save anyway?`)) e.preventDefault();
  }

  return (
    <form action={formAction} onSubmit={confirmDropped} className="grid gap-5 lg:grid-cols-[1fr_300px]">
      <CsrfField />
      {Object.entries(hidden).map(([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
      <input type="hidden" name="kra" value={payload} />

      <div className="min-w-0 space-y-4">
        {starting ? (
          <section className="card space-y-6 p-4 md:p-6">
            <div>
              <h2 className="text-lg font-semibold">How do you want to start?</h2>
              <p className="text-sm text-gray-500">Pick one. You can change every point afterwards.</p>
            </div>

            {presets.length > 0 && (
              <div>
                <p className="label">Use a ready-made KRA</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {presets.map((p) => (
                    <button key={p.id} type="button" onClick={() => loadPreset(p)} className="rounded-xl border border-gray-200 p-3 text-left transition hover:border-brand hover:bg-brand-50/50 active:scale-[0.99]">
                      <span className="block font-medium text-gray-900">{p.name}</span>
                      {p.description && <span className="mt-0.5 line-clamp-2 block text-xs text-gray-500">{p.description}</span>}
                      <span className="mt-2 block text-xs font-medium text-brand">
                        {p.sections.length} KRAs · {p.sections.reduce((a, s) => a + s.points.length, 0)} points
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="label" htmlFor="paste">{presets.length > 0 ? "Or paste" : "Paste"} your KRA from Excel</label>
              <p className="mb-2 text-xs text-gray-500">In your KRA Excel file, select the KRA, KPI and Weightage columns, press Ctrl+C, and paste here.</p>
              <textarea id="paste" rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} className="field font-mono text-xs" placeholder={"KRA\tKPI\tWeightage\nDevelop Applications (Coding)\t1. Develop and maintain …\t40"} />
              <button type="button" onClick={readPaste} disabled={!paste.trim()} className="btn-primary mt-2">Read my KRA</button>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-4">
              {points.length > 0 ? (
                <button type="button" onClick={() => setStarting(false)} className="btn-secondary">Back to my KRA</button>
              ) : (
                <button type="button" onClick={() => { addSection(); setStarting(false); }} className="btn-secondary">Start with an empty KRA</button>
              )}
            </div>
            {note?.tone === "bad" && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{note.text}</p>}
          </section>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-gray-500">Tap a point to change it.</p>
              <button type="button" onClick={() => { setNote(null); setStarting(true); }} className="text-sm font-medium text-brand hover:underline">
                Start over
              </button>
            </div>

            {note && (
              <p className={`rounded-xl px-3 py-2 text-sm ${note.tone === "bad" ? "bg-red-50 text-red-700" : note.tone === "warn" ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"}`}>{note.text}</p>
            )}

            {mode === "preset" && (
              <section className="card grid gap-3 p-4 md:grid-cols-2">
                <div><label className="label" htmlFor="kname">Preset name</label><input id="kname" value={name} maxLength={L.name} onChange={(e) => setName(e.target.value)} className="field" placeholder="e.g. Senior Developer" /></div>
                <div><label className="label" htmlFor="kdesc">Description</label><input id="kdesc" value={description} maxLength={L.description} onChange={(e) => setDescription(e.target.value)} className="field" /></div>
              </section>
            )}

            {sections.map((s, i) => (
              <section key={s._k} className="card overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 bg-gray-50 px-3 py-2.5 sm:flex-nowrap">
                  <input
                    value={s.name}
                    maxLength={L.sectionName}
                    onChange={(e) => setSection(i, { name: e.target.value })}
                    className={`min-w-0 flex-1 basis-full rounded-lg sm:basis-0 border border-transparent bg-transparent px-2 py-1.5 font-semibold text-gray-900 outline-none placeholder:font-normal placeholder:text-gray-400 hover:border-gray-300 focus:border-brand focus:bg-white ${s.name.trim() ? "" : "border-amber-300 bg-white"}`}
                    placeholder="KRA name, e.g. Code Quality & Security"
                    aria-label="KRA name"
                  />
                  <label className="ml-auto flex shrink-0 items-center gap-1 text-xs text-gray-500 sm:ml-0">
                    Weight
                    <input type="number" min="0" max="100" step="1" value={s.weight} onChange={(e) => setSection(i, { weight: e.target.value })} className="field w-16 px-2 py-1.5 text-sm" />
                  </label>
                  <button type="button" disabled={i === 0} onClick={() => setSections(move(sections, i, i - 1))} className="shrink-0 rounded-lg p-1.5 text-gray-400 hover:bg-gray-200 hover:text-gray-700 disabled:opacity-30" aria-label="Move KRA up">↑</button>
                  <button type="button" disabled={i === sections.length - 1} onClick={() => setSections(move(sections, i, i + 1))} className="shrink-0 rounded-lg p-1.5 text-gray-400 hover:bg-gray-200 hover:text-gray-700 disabled:opacity-30" aria-label="Move KRA down">↓</button>
                  <button type="button" onClick={() => confirm(`Remove "${s.name || "this KRA"}" and its points?`) && setSections(sections.filter((_, j) => j !== i))} className="shrink-0 rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove KRA">
                    <Icon name="trash" className="h-4 w-4" />
                  </button>
                </div>

                {s.points.length === 0 && <p className="px-4 py-4 text-sm text-gray-500">No KPI points yet. Add one below.</p>}

                <ul className="divide-y divide-gray-100">
                  {s.points.map((p, pi) => {
                    const custom = !p.lib_key;
                    const warn = needsForm(p) || !p.text.trim();
                    const open = openKey === p._k;
                    const color = p.rule === "accepted" ? "#9ca3af" : FORMS[p.form_key]?.color ?? "#d97706";

                    if (!open) {
                      return (
                        <li key={p._k} id={p._k}>
                          <button type="button" onClick={() => setOpenKey(p._k)} className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-gray-50 ${warn ? "bg-amber-50/70" : ""}`}>
                            <span className="pt-0.5 text-sm font-semibold text-gray-400">{pi + 1}.</span>
                            <span className="min-w-0 flex-1">
                              <span className={`line-clamp-2 block text-sm ${p.text.trim() ? "text-gray-800" : "text-gray-400 italic"}`}>{p.text.trim() || "No text yet"}</span>
                              <span className={`mt-1 inline-flex items-center gap-1.5 text-xs ${warn ? "font-medium text-amber-700" : "text-gray-500"}`}>
                                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
                                {evidenceText(p)}
                                {p.rule === "count" && p.target != null && <span className="pill tone-info ml-1">Target {p.target}/year</span>}
                              </span>
                            </span>
                            <span className="pt-0.5 text-xs font-medium text-gray-400">Edit</span>
                          </button>
                        </li>
                      );
                    }

                    return (
                      <li key={p._k} id={p._k} className="space-y-3 bg-brand-50/40 px-4 py-3 ring-1 ring-brand/20 ring-inset">
                        <div>
                          <label className="label text-xs" htmlFor={`${p._k}-text`}>KPI point {pi + 1}</label>
                          <textarea id={`${p._k}-text`} value={p.text} rows={3} maxLength={Math.max(L.text, p.text.length)} autoFocus={!p.text} onChange={(e) => setPoint(i, pi, { text: e.target.value })} className={`field text-sm ${p.text.trim() ? "" : "field-error"}`} placeholder="KPI point as written in your KRA" />
                        </div>

                        <div>
                          <label className="label text-xs" htmlFor={`${p._k}-ev`}>How will you prove it?</label>
                          <select id={`${p._k}-ev`} value={p.lib_key ?? (p.rule === "accepted" ? "__accepted" : "__custom")} onChange={(e) => chooseEvidence(i, pi, e.target.value, p)} className="field text-sm">
                            <LibraryOptions />
                            <optgroup label="Other">
                              <option value="__custom">Something else – I&apos;ll choose the form</option>
                              <option value="__accepted">Nothing to log (accepted by TL)</option>
                            </optgroup>
                          </select>
                          {!custom && <p className="mt-1 text-xs text-gray-500">→ {evidenceText(p)}</p>}
                        </div>

                        {custom && p.rule !== "accepted" && (
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                              <label className="label text-xs" htmlFor={`${p._k}-form`}>Logged in</label>
                              <select id={`${p._k}-form`} value={p.form_key ?? ""} onChange={(e) => setPoint(i, pi, { form_key: e.target.value || null, types: null })} className={`field text-sm ${needsForm(p) ? "field-error" : ""}`}>
                                <option value="">Choose a form…</option>
                                {FORM_KEYS.map((f) => <option key={f} value={f}>{FORMS[f].label}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className="label text-xs" htmlFor={`${p._k}-rule`}>Counts as done when</label>
                              <select id={`${p._k}-rule`} value={p.rule} onChange={(e) => setPoint(i, pi, { rule: e.target.value })} className="field text-sm">
                                {Object.entries(RULES).filter(([r]) => r !== "accepted").map(([r, label]) => <option key={r} value={r}>{label}</option>)}
                              </select>
                            </div>
                            {typeOptions(p.form_key).length > 0 && (
                              <div className="sm:col-span-2">
                                <p className="label text-xs">Which types count</p>
                                <div className="flex flex-wrap gap-1.5">
                                  {typeOptions(p.form_key).map((o) => {
                                    const on = p.types?.includes(o);
                                    return (
                                      <button type="button" key={o} aria-pressed={Boolean(on)} onClick={() => setPoint(i, pi, { types: on ? p.types.filter((x) => x !== o) : [...(p.types ?? []), o] })} className={`rounded-full border px-3 py-1 text-xs ${on ? "border-brand bg-brand text-white" : "border-gray-300 bg-white text-gray-600"}`}>{o}</button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {p.rule === "count" && (
                          <label className="flex items-center gap-2 text-xs text-gray-600">
                            Target per year
                            <input type="number" min="1" max="999" step="1" value={p.target ?? ""} onChange={(e) => setPoint(i, pi, { target: e.target.value === "" ? null : Number(e.target.value) })} className="field w-20 py-1 text-sm" placeholder="1" />
                            <span className="text-gray-400">(empty = at least 1)</span>
                          </label>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex gap-2">
                            <button type="button" disabled={pi === 0} onClick={() => setSection(i, { points: move(s.points, pi, pi - 1) })} className="btn-secondary px-3 py-1.5 text-xs">↑ Move up</button>
                            <button type="button" disabled={pi === s.points.length - 1} onClick={() => setSection(i, { points: move(s.points, pi, pi + 1) })} className="btn-secondary px-3 py-1.5 text-xs">↓ Move down</button>
                            <button type="button" onClick={() => { setSection(i, { points: s.points.filter((_, q) => q !== pi) }); setOpenKey(null); }} className="btn-danger px-3 py-1.5 text-xs">
                              <Icon name="trash" className="h-3.5 w-3.5" /> Remove
                            </button>
                          </div>
                          <button type="button" onClick={() => setOpenKey(null)} className="btn-primary px-4 py-1.5 text-xs">Done</button>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <div className="border-t border-gray-100 px-4 py-2.5">
                  <select value="" onChange={(e) => addPoint(i, e.target.value)} className="w-full cursor-pointer rounded-lg bg-transparent py-1 text-sm font-medium text-brand outline-none sm:w-auto" aria-label="Add a KPI point">
                    <option value="">+ Add a KPI point</option>
                    <LibraryOptions />
                    <optgroup label="Other"><option value="__custom">Write my own point…</option></optgroup>
                  </select>
                </div>
              </section>
            ))}

            <button type="button" onClick={addSection} className="btn-secondary w-full border-dashed sm:w-auto">
              <Icon name="plus" /> Add a KRA
            </button>

            <div className="space-y-2 lg:hidden">{messages}</div>
          </>
        )}
      </div>

      {/* Summary + save */}
      <aside className="lg:sticky lg:top-6 lg:self-start">
        <div className="card space-y-4 p-4">
          <div>
            <p className="text-xs font-semibold tracking-wide text-gray-500 uppercase">{words.kra}</p>
            <p className="mt-1 text-sm text-gray-800">{sections.length} KRA{sections.length === 1 ? "" : "s"} · {points.length} KPI point{points.length === 1 ? "" : "s"}</p>
            <p className={`text-xs ${points.length > L.points || sections.length > L.sections ? "font-medium text-red-700" : "text-gray-400"}`}>Up to {L.sections} KRAs and {L.points} points</p>
          </div>

          <div>
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-gray-600">Total weight</span>
              <span className={`font-semibold ${totalWeight === 100 ? "text-emerald-700" : "text-amber-700"}`}>{totalWeight} / 100</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-100">
              <div className={`h-full rounded-full transition-all ${totalWeight === 100 ? "bg-emerald-500" : "bg-amber-400"}`} style={{ width: `${Math.min(totalWeight, 100)}%` }} />
            </div>
            {totalWeight !== 100 && sections.length > 0 && !starting && (
              <button type="button" onClick={makeTotal100} className="mt-2 text-xs font-semibold text-brand hover:underline">Make total 100</button>
            )}
          </div>

          {problems.length > 0 ? (
            <div className="rounded-xl bg-amber-50 p-3">
              <p className="text-sm font-semibold text-amber-900">{problems.length} thing{problems.length === 1 ? "" : "s"} to fix</p>
              <ul className="mt-1.5 space-y-1">
                {problems.slice(0, 5).map((pr, n) => (
                  <li key={n} className="flex items-start justify-between gap-2 text-xs text-amber-900">
                    <span>{pr.text}</span>
                    {pr.key && !starting && <button type="button" onClick={() => showProblem(pr.key)} className="shrink-0 font-semibold underline">Show me</button>}
                  </li>
                ))}
              </ul>
            </div>
          ) : points.length > 0 ? (
            <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">✓ Ready to save</p>
          ) : null}

          {dropped.length > 0 && (
            <p role="status" className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
              <b>Heads up:</b> {droppedText} this year {dropped.length === 1 ? "is" : "are"} in a form that&apos;s no longer in this KRA. They&apos;re kept and still show in a &ldquo;not in KRA&rdquo; sheet tab and the Excel file, but no longer count towards the KRA.
            </p>
          )}

          {forms.length > 0 && (
            <div>
              <p className="text-xs font-semibold tracking-wide text-gray-500 uppercase">{words.logIn}</p>
              <ul className="mt-2 space-y-1.5">
                {forms.map((f) => (
                  <li key={f} className="text-sm">
                    <span className="flex items-center gap-2 font-medium"><span className="h-2.5 w-2.5 rounded-full" style={{ background: FORMS[f].color }} />{FORMS[f].label}</span>
                    {allowedTypes(f, points).length > 0 && <span className="block pl-4.5 text-xs text-gray-500">{allowedTypes(f, points).join(", ")}</span>}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-gray-500">{words.excel} a Summary tab plus one tab for each of these.</p>
            </div>
          )}

          <div className="hidden space-y-2 lg:block">{messages}</div>
          <button className="btn-primary hidden w-full py-3 lg:flex" disabled={pending || points.length === 0}>{saveLabel}</button>
          {mode === "personal" && <p className="text-xs text-gray-500">{self ? "Your" : "Their"} entries stay as they are; the dashboard re-checks them against these points.</p>}
        </div>
      </aside>

      {/* Phones: Save stays in reach */}
      <div className="sticky bottom-20 z-10 lg:hidden">
        <button className="btn-primary w-full py-3 shadow-lg shadow-brand/20" disabled={pending || points.length === 0}>
          {saveLabel}{problems.length > 0 && !pending ? ` · ${problems.length} to fix` : ""}
        </button>
      </div>
    </form>
  );
}
