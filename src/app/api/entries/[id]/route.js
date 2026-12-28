import { NextResponse } from "next/server";
import { apiUser, jsonError, readJsonBody } from "@/server/api";
import { loadUserKra } from "@/server/kra";
import { saveEntry, deleteEntry, getEntry } from "@/server/entries";
import { kraYearOf, todayIso } from "@/lib/forms";

async function entryId(params) {
  const { id } = await params;
  return /^\d{1,15}$/.test(id) ? Number(id) : null;
}

// Body: { data, partial?, base? }
//   partial        default true: only the given fields change (cell edits);
//                  false replaces the whole entry
//   base           the entry data the form was opened with; if it changed
//                  since, the reply is 409 with { current } (nothing saved)
export async function PATCH(request, { params }) {
  const { user, error } = await apiUser(request);
  if (error) return error;
  const id = await entryId(params);
  const existing = id && (await getEntry(user.id, id));
  if (!existing) return jsonError(404, "Entry not found.");

  const { data: body, error: bad } = await readJsonBody(request);
  if (bad) return bad;
  if (!body?.data || typeof body.data !== "object" || Array.isArray(body.data)) return jsonError(400, "Nothing to save.");

  // The KRA of the entry's own year (falls back to the latest one).
  const kra = await loadUserKra(user.id, kraYearOf(existing.entry_date || todayIso()));
  if (!kra) return jsonError(409, "No KRA is assigned to you yet.");
  const result = await saveEntry(user.id, kra, existing.kind, body.data, id, { partial: body.partial !== false, base: body.base ?? null });
  if (!result.ok) {
    return jsonError(result.status ?? 422, result.errors?._ ?? "Please fix the highlighted fields.", { errors: result.errors, conflict: Boolean(result.conflict), current: result.current });
  }
  return NextResponse.json({ ok: true, id, unchanged: Boolean(result.unchanged), data: result.data });
}

export async function DELETE(request, { params }) {
  const { user, error } = await apiUser(request);
  if (error) return error;
  const id = await entryId(params);
  if (!id || !(await deleteEntry(user.id, id))) return jsonError(404, "Entry not found.");
  return NextResponse.json({ ok: true });
}
