import "server-only";
import { cache } from "react";
import { json, query, queryOne, transaction } from "@/server/db";
import { FORMS, isFormKey } from "@/lib/forms";
import { RULES } from "@/lib/coverage";
import { evidenceOf, isLibraryKey, KRA_LIMITS } from "@/lib/kpiLibrary";

// A "template" is a KRA: sections (with weights) and KPI points.
// owner_user_id NULL  = shared preset (Admin → KRA presets)
// owner_user_id = id  = that person's own KRA (My KRA)

function parsePoint(row) {
  return { ...row, types: json(row.types) ?? null };
}

// The three reads run at the same time (one round trip to the database, not three).
export async function loadTemplate(templateId) {
  const [template, sections, pointRows] = await Promise.all([
    queryOne("SELECT id, name, description, owner_user_id FROM templates WHERE id = ?", [templateId]),
    query("SELECT id, name, weight, position FROM template_sections WHERE template_id = ? ORDER BY position, id", [templateId]),
    query(
      "SELECT id, section_id, position, text, lib_key, form_key, types, rule, target FROM template_points WHERE template_id = ? ORDER BY position, id",
      [templateId]
    ),
  ]);
  if (!template) return null;
  const points = pointRows.map(parsePoint);
  return { ...template, sections: sections.map((s) => ({ ...s, points: points.filter((p) => p.section_id === s.id) })) };
}

// The user's KRA for a year (falls back to their latest year; kraYear says
// which year it is from), with any
// per-person weight/target overrides applied.
export const loadUserKra = cache(async (userId, year) => {
  // This year's row, or else the latest one, in a single query.
  const row = await queryOne(
    "SELECT kra_year, template_id, overrides FROM user_kra WHERE user_id = ? ORDER BY kra_year = ? DESC, kra_year DESC LIMIT 1",
    [userId, year]
  );
  if (!row) return null;
  const template = await loadTemplate(row.template_id);
  if (!template) return null;
  const overrides = json(row.overrides) ?? {};
  const weights = overrides.weights ?? {};
  const targets = overrides.targets ?? {};
  const sections = template.sections.map((s) => ({
    ...s,
    weight: weights[s.id] ?? s.weight,
    points: s.points.map((p) => ({ ...p, target: Object.hasOwn(targets, p.id) ? targets[p.id] : p.target })),
  }));
  return { ...template, personal: template.owner_user_id === userId, kraYear: row.kra_year, sections, points: sections.flatMap((s) => s.points) };
});

// Shared presets only (personal KRAs are not listed).
export async function listPresets() {
  return query(
    `SELECT t.id, t.name, t.description,
            (SELECT COUNT(*) FROM template_points p WHERE p.template_id = t.id) AS point_count,
            (SELECT COUNT(DISTINCT k.user_id) FROM user_kra k WHERE k.template_id = t.id) AS user_count
       FROM templates t WHERE t.owner_user_id IS NULL ORDER BY t.name`
  );
}

// A positive whole-number id from a form field or URL, or null.
export function toId(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (typeof value === "string" && !/^\d{1,15}$/.test(value.trim())) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

// Whole numbers only: 40 or "40" (not true, "", "1e2" or [5]). Anything else is NaN.
function wholeNumber(value) {
  if (typeof value === "number") return Number.isInteger(value) ? value : NaN;
  if (typeof value === "string" && /^\d{1,4}$/.test(value.trim())) return Number(value);
  return NaN;
}

const short = (text) => (text.length > 40 ? `${text.slice(0, 40)}…` : text);

// Checks a KRA sent by the builder. Library points always get the library's
// evidence settings (the browser can't change how they are judged); custom
// points must say which form records them.
export function validateTemplate(input) {
  const L = KRA_LIMITS;
  const name = String(input?.name ?? "").trim();
  if (!name) return { ok: false, error: "Give it a name." };
  if (name.length > L.name) return { ok: false, error: `The name is too long (up to ${L.name} characters).` };
  const description = String(input?.description ?? "").trim();
  if (description.length > L.description) return { ok: false, error: `The description is too long (up to ${L.description} characters).` };
  if (!Array.isArray(input?.sections) || input.sections.length === 0) return { ok: false, error: "Add at least one KRA section." };
  if (input.sections.length > L.sections) return { ok: false, error: `A KRA can have at most ${L.sections} sections. This one has ${input.sections.length}.` };
  const total = input.sections.reduce((a, s) => a + (Array.isArray(s?.points) ? s.points.length : 0), 0);
  if (total > L.points) return { ok: false, error: `A KRA can have at most ${L.points} points. This one has ${total}.` };

  const sections = [];
  const seenSections = new Set();
  const seenPoints = new Set();
  // A repeated id (only in a hand-made request) becomes a new row instead of overwriting another one.
  const uniqueId = (raw, seen) => {
    const id = toId(raw);
    if (!id || seen.has(id)) return null;
    seen.add(id);
    return id;
  };
  for (const s of input.sections) {
    const sName = String(s?.name ?? "").trim();
    if (!sName) return { ok: false, error: "Every KRA section needs a name." };
    if (sName.length > L.sectionName) return { ok: false, error: `The KRA name "${short(sName)}" is too long (up to ${L.sectionName} characters).` };
    const weight = wholeNumber(s?.weight);
    if (!Number.isInteger(weight) || weight < 0 || weight > 100) return { ok: false, error: `Weight of "${short(sName)}" must be a whole number 0–100.` };
    if (!Array.isArray(s?.points) || s.points.length === 0) return { ok: false, error: `"${short(sName)}" has no KPI points. Add one or remove that KRA.` };
    if (s.points.length > L.pointsPerSection) return { ok: false, error: `"${short(sName)}" can have at most ${L.pointsPerSection} points.` };
    const points = [];
    for (const p of s.points) {
      const text = String(p?.text ?? "").trim();
      if (!text) return { ok: false, error: `Every point in "${short(sName)}" needs text.` };
      if (text.length > L.text) return { ok: false, error: `The point "${short(text)}" is too long (up to ${L.text} characters).` };
      const target = p?.target === "" || p?.target == null ? null : wholeNumber(p.target);
      if (target !== null && (!Number.isInteger(target) || target < 1 || target > 999)) return { ok: false, error: `The target of "${short(text)}" must be a whole number from 1 to 999.` };
      const id = uniqueId(p?.id, seenPoints);

      if (isLibraryKey(p?.lib_key)) {
        points.push({ id, text, ...evidenceOf(p.lib_key), target });
        continue;
      }
      const rule = typeof p?.rule === "string" && Object.hasOwn(RULES, p.rule) ? p.rule : "count";
      const formKey = rule === "accepted" ? null : rule === "no_bugs" || rule === "on_time" ? "worklog" : isFormKey(p?.form_key) ? p.form_key : null;
      if (rule !== "accepted" && !formKey) return { ok: false, error: `Choose where "${short(text)}" is recorded.` };
      const typeField = formKey && FORMS[formKey].typeField;
      const options = typeField ? FORMS[formKey].fields.find((f) => f.key === typeField).options : [];
      const types = Array.isArray(p?.types) ? [...new Set(p.types.filter((t) => options.includes(t)))] : [];
      points.push({ id, text, lib_key: null, form_key: formKey, types: types.length ? types : null, rule, target });
    }
    sections.push({ id: uniqueId(s?.id, seenSections), name: sName, weight, points });
  }
  return { ok: true, value: { name, description, sections } };
}

// Writes a KRA inside a transaction (q), keeping the ids of rows that still
// exist. templateId null = new. New points go in with one INSERT per section.
async function writeTemplate(q, templateId, value, ownerUserId) {
  let id = templateId;
  if (id) await q("UPDATE templates SET name = ?, description = ? WHERE id = ?", [value.name, value.description, id]);
  else id = (await q("INSERT INTO templates (name, description, owner_user_id) VALUES (?, ?, ?)", [value.name, value.description, ownerUserId])).insertId;

  const oldSections = new Set((await q("SELECT id FROM template_sections WHERE template_id = ?", [id])).map((r) => r.id));
  const oldPoints = new Set((await q("SELECT id FROM template_points WHERE template_id = ?", [id])).map((r) => r.id));
  const keptSections = new Set();
  const keptPoints = new Set();

  for (const [si, s] of value.sections.entries()) {
    let sectionId = s.id && oldSections.has(s.id) ? s.id : null;
    if (sectionId) await q("UPDATE template_sections SET name = ?, weight = ?, position = ? WHERE id = ?", [s.name, s.weight, si, sectionId]);
    else sectionId = (await q("INSERT INTO template_sections (template_id, name, weight, position) VALUES (?, ?, ?, ?)", [id, s.name, s.weight, si])).insertId;
    keptSections.add(sectionId);

    const fresh = [];
    for (const [pi, p] of s.points.entries()) {
      const args = [sectionId, pi, p.text, p.lib_key, p.form_key, p.types ? JSON.stringify(p.types) : null, p.rule, p.target];
      if (p.id && oldPoints.has(p.id)) {
        await q("UPDATE template_points SET section_id = ?, position = ?, text = ?, lib_key = ?, form_key = ?, types = ?, rule = ?, target = ? WHERE id = ?", [...args, p.id]);
        keptPoints.add(p.id);
      } else {
        fresh.push([id, ...args]);
      }
    }
    if (fresh.length) await q("INSERT INTO template_points (template_id, section_id, position, text, lib_key, form_key, types, rule, target) VALUES ?", [fresh]);
  }
  const dropPoints = [...oldPoints].filter((x) => !keptPoints.has(x));
  const dropSections = [...oldSections].filter((x) => !keptSections.has(x));
  if (dropPoints.length) await q("DELETE FROM template_points WHERE id IN (?)", [dropPoints]);
  if (dropSections.length) {
    await q("DELETE FROM template_points WHERE section_id IN (?)", [dropSections]);
    await q("DELETE FROM template_sections WHERE id IN (?)", [dropSections]);
  }
  return id;
}

// Saves a KRA (a shared preset when ownerUserId is null). templateId null = new.
export async function saveTemplate(templateId, value, ownerUserId = null) {
  return transaction((q) => writeTemplate(q, templateId, value, ownerUserId));
}

// Deletes a person's own KRA copies that no KRA year uses any more.
async function deleteUnusedCopies(q, userId) {
  const ids = (
    await q("SELECT t.id FROM templates t WHERE t.owner_user_id = ? AND NOT EXISTS (SELECT 1 FROM user_kra k WHERE k.template_id = t.id) FOR UPDATE", [userId])
  ).map((r) => r.id);
  if (!ids.length) return;
  await q("DELETE FROM template_points WHERE template_id IN (?)", [ids]);
  await q("DELETE FROM template_sections WHERE template_id IN (?)", [ids]);
  await q("DELETE FROM templates WHERE id IN (?) AND owner_user_id = ?", [ids, userId]);
}

const SET_USER_KRA =
  "INSERT INTO user_kra (user_id, kra_year, template_id, overrides) VALUES (?, ?, ?, NULL) ON DUPLICATE KEY UPDATE template_id = VALUES(template_id), overrides = NULL";

// Saves a person's own KRA for a year. The first time (or when they were on a
// shared preset) it becomes a new personal copy, so presets and other people
// are never changed; the old copy that nothing uses any more is deleted.
// Everything runs in one transaction under a lock on the user's row, so
// parallel saves can't leave extra copies. The reads after the lock are
// locking reads too: a plain SELECT would see the data from before a save
// that just finished, and make another copy. Entries are not affected: they are
// matched to points by form and type when the dashboard is drawn.
export async function saveUserKra(userId, year, value) {
  return transaction(async (q) => {
    await q("SELECT id FROM users WHERE id = ? FOR UPDATE", [userId]);
    const [current] = await q(
      "SELECT k.template_id, t.owner_user_id FROM user_kra k JOIN templates t ON t.id = k.template_id WHERE k.user_id = ? AND k.kra_year = ? FOR UPDATE",
      [userId, year]
    );
    const ownId = current && current.owner_user_id === userId ? current.template_id : null;
    // Ids from a preset (or last year's KRA) must not update those rows.
    const clean = ownId ? value : { ...value, sections: value.sections.map((s) => ({ ...s, id: null, points: s.points.map((p) => ({ ...p, id: null })) })) };
    const templateId = await writeTemplate(q, ownId, clean, userId);
    await q(SET_USER_KRA, [userId, year, templateId]);
    await deleteUnusedCopies(q, userId);
    return templateId;
  });
}

// Puts a person on a shared preset. Their own copy for this year, if any, is deleted
// (other years keep theirs).
export async function assignPreset(userId, year, presetId) {
  await transaction(async (q) => {
    await q("SELECT id FROM users WHERE id = ? FOR UPDATE", [userId]);
    await q(SET_USER_KRA, [userId, year, presetId]);
    await deleteUnusedCopies(q, userId);
  });
}
