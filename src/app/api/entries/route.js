import { NextResponse } from "next/server";
import { apiUser, jsonError, readJsonBody } from "@/server/api";
import { loadUserKra } from "@/server/kra";
import { saveEntry } from "@/server/entries";
import { isFormKey, kraYearOf, todayIso, allowedForms } from "@/lib/forms";

export async function POST(request) {
  const { user, error } = await apiUser(request);
  if (error) return error;
  const { data: body, error: bad } = await readJsonBody(request);
  if (bad) return bad;
  if (!body || !isFormKey(body.kind)) return jsonError(400, "Unknown form.");
  if (!body.data || typeof body.data !== "object" || Array.isArray(body.data)) return jsonError(400, "Nothing to save.");

  const kra = await loadUserKra(user.id, kraYearOf(todayIso()));
  if (!kra) return jsonError(409, "No KRA is assigned to you yet. Ask your admin.");
  if (!allowedForms(kra.points).includes(body.kind)) return jsonError(422, "This form isn't part of your KRA.", { code: "form_not_in_kra" });

  const result = await saveEntry(user.id, kra, body.kind, body.data);
  if (!result.ok) return jsonError(result.status ?? 422, result.errors?._ ?? "Please fix the highlighted fields.", { errors: result.errors });
  return NextResponse.json({ ok: true, id: result.id, duplicate: Boolean(result.duplicate) }, { status: result.duplicate ? 200 : 201 });
}
