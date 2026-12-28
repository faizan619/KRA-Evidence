"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { query, queryOne, isDuplicateKeyError } from "@/server/db";
import { requireUser, destroyAllSessionsFor } from "@/server/session";
import { verifyCsrf, CSRF_ERROR } from "@/server/csrf";
import { hashPassword } from "@/server/password";
import { loadTemplate, validateTemplate, saveTemplate, assignPreset, toId } from "@/server/kra";
import { kraYearOf, todayIso } from "@/lib/forms";

const tempPassword = () => randomBytes(9).toString("base64url");
const EMAIL = /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
// The users table holds names up to 100 and emails up to 190 characters.
const MAX_NAME = 100;
const MAX_EMAIL = 190;

// Reads and checks name + email. Too-long values are refused, never cut short.
function readPerson(formData) {
  const name = String(formData.get("name") ?? "").replace(/[\u0000-\u001F\u007F]/g, "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = formData.get("role") === "admin" ? "admin" : "staff";
  let error = null;
  if (!name) error = "Enter a name.";
  else if (name.length > MAX_NAME) error = `The name is too long (up to ${MAX_NAME} characters).`;
  else if (email.length > MAX_EMAIL) error = `The email is too long (up to ${MAX_EMAIL} characters).`;
  else if (!EMAIL.test(email)) error = "Enter a valid email, like name@company.com.";
  return { name, email, role, error };
}

// Picked preset id: "" = none, a bad value = error.
function readPresetId(formData, field) {
  const raw = String(formData.get(field) ?? "").trim();
  if (!raw) return { presetId: null };
  const presetId = toId(raw);
  return presetId ? { presetId } : { error: "Pick a KRA preset." };
}

async function admin(formData) {
  if (!(await verifyCsrf(formData))) return null;
  return requireUser({ admin: true });
}

export async function createUser(_prev, formData) {
  const me = await admin(formData);
  if (!me) return CSRF_ERROR;
  const { name, email, role, error } = readPerson(formData);
  // Sent back on an error, so the form keeps what was typed.
  const values = { name: String(formData.get("name") ?? ""), email: String(formData.get("email") ?? ""), role, template_id: String(formData.get("template_id") ?? "") };
  if (error) return { ok: false, error, values };
  const preset = readPresetId(formData, "template_id"); // empty = they set up their own KRA
  if (preset.error) return { ok: false, error: preset.error, values };
  const { presetId } = preset;
  if (presetId && !(await queryOne("SELECT id FROM templates WHERE id = ? AND owner_user_id IS NULL", [presetId]))) return { ok: false, error: "Pick a KRA preset.", values };

  const password = tempPassword();
  try {
    const r = await query("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES (?, ?, ?, ?, TRUE)", [name, email, await hashPassword(password), role]);
    if (presetId) await assignPreset(r.insertId, kraYearOf(todayIso()), presetId);
  } catch (error) {
    if (isDuplicateKeyError(error)) return { ok: false, error: "A user with this email already exists.", values };
    throw error;
  }
  revalidatePath("/admin/users");
  return {
    ok: true,
    message: `Created ${name}. ${presetId ? "" : "They'll set up their KRA after logging in. "}Share this temporary password privately; they'll choose their own at first login:`,
    password,
    name,
    email,
  };
}

export async function updateUser(_prev, formData) {
  const me = await admin(formData);
  if (!me) return CSRF_ERROR;
  const id = toId(formData.get("id"));
  const user = id ? await queryOne("SELECT id FROM users WHERE id = ?", [id]) : null;
  if (!user) return { ok: false, error: "User not found." };
  const person = readPerson(formData);
  const { name, email } = person;
  let role = person.role;
  let active = formData.get("is_active") === "on";
  if (id === me.id) { role = "admin"; active = true; } // can't lock yourself out
  // Sent back on an error, so the form keeps what was typed.
  const values = { name: String(formData.get("name") ?? ""), email: String(formData.get("email") ?? ""), role, is_active: active, preset_id: String(formData.get("preset_id") ?? "") };
  if (person.error) return { ok: false, error: person.error, values };

  // Optional: switch them to a preset (their own KRA copy for this year is deleted).
  const preset = readPresetId(formData, "preset_id");
  if (preset.error) return { ok: false, error: preset.error, values };
  const { presetId } = preset;
  if (presetId && !(await queryOne("SELECT id FROM templates WHERE id = ? AND owner_user_id IS NULL", [presetId]))) return { ok: false, error: "Pick a KRA preset.", values };

  try {
    await query("UPDATE users SET name = ?, email = ?, role = ?, is_active = ? WHERE id = ?", [name, email, role, active, id]);
  } catch (error) {
    if (isDuplicateKeyError(error)) return { ok: false, error: "Another user has this email.", values };
    throw error;
  }
  if (presetId) await assignPreset(id, kraYearOf(todayIso()), presetId);
  if (!active) await destroyAllSessionsFor(id);
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${id}`);
  return { ok: true, message: presetId ? "Saved, and the preset is now their KRA." : "Saved." };
}

export async function resetPassword(_prev, formData) {
  const me = await admin(formData);
  if (!me) return CSRF_ERROR;
  const id = toId(formData.get("id"));
  if (!id) return { ok: false, error: "User not found." };
  if (id === me.id) return { ok: false, error: "Change your own password on the Account page." };
  const user = await queryOne("SELECT name, email FROM users WHERE id = ?", [id]);
  if (!user) return { ok: false, error: "User not found." };
  const password = tempPassword();
  await query("UPDATE users SET password_hash = ?, must_change_password = TRUE WHERE id = ?", [await hashPassword(password), id]);
  await destroyAllSessionsFor(id);
  return { ok: true, message: `New temporary password for ${user.name}. They've been signed out everywhere.`, password, name: user.name, email: user.email };
}

// Preset editor (KraBuilder) sends the whole KRA as JSON in "kra".
export async function saveTemplateAction(_prev, formData) {
  const me = await admin(formData);
  if (!me) return CSRF_ERROR;
  let input;
  try {
    input = JSON.parse(String(formData.get("kra") ?? ""));
  } catch {
    return { ok: false, error: "Could not read the preset." };
  }
  const check = validateTemplate(input);
  if (!check.ok) return check;
  const rawId = String(formData.get("id") ?? "").trim(); // empty = a new preset
  const presetId = rawId ? toId(rawId) : null;
  if (rawId && !presetId) return { ok: false, error: "Preset not found." };
  const existing = presetId ? await queryOne("SELECT id FROM templates WHERE id = ? AND owner_user_id IS NULL", [presetId]) : null;
  if (presetId && !existing) return { ok: false, error: "Preset not found." };
  const id = await saveTemplate(existing?.id ?? null, check.value);
  revalidatePath("/admin/templates");
  if (!existing) redirect(`/admin/templates/${id}?saved=1`);
  return { ok: true, message: "Preset saved. People using it see the change straight away." };
}

export async function duplicateTemplate(formData) {
  const me = await admin(formData);
  if (!me) return;
  const sourceId = toId(formData.get("id"));
  const source = sourceId ? await loadTemplate(sourceId) : null;
  if (!source || source.owner_user_id) return;
  const copy = {
    name: `${source.name} (copy)`.slice(0, 120),
    description: source.description,
    sections: source.sections.map((s) => ({ ...s, id: null, points: s.points.map((p) => ({ ...p, id: null })) })),
  };
  const id = await saveTemplate(null, copy);
  redirect(`/admin/templates/${id}`);
}

export async function deleteTemplate(formData) {
  const me = await admin(formData);
  if (!me) return;
  const id = toId(formData.get("id"));
  if (!id || !(await queryOne("SELECT id FROM templates WHERE id = ? AND owner_user_id IS NULL", [id]))) redirect("/admin/templates");
  const used = await queryOne("SELECT COUNT(*) AS n FROM user_kra WHERE template_id = ?", [id]);
  if (Number(used?.n) > 0) redirect(`/admin/templates/${id}?inuse=1`);
  await query("DELETE FROM template_points WHERE template_id = ?", [id]);
  await query("DELETE FROM template_sections WHERE template_id = ?", [id]);
  await query("DELETE FROM templates WHERE id = ?", [id]);
  revalidatePath("/admin/templates");
  redirect("/admin/templates");
}
