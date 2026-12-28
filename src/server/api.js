import "server-only";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/session";
import { verifyCsrfToken } from "@/server/csrf";
import { CSRF_HEADER } from "@/server/cookies";

export const jsonError = (status, error, extra = {}) => NextResponse.json({ ok: false, error, ...extra }, { status });

// Logged-in user for an API call that changes data, or an error response.
export async function apiUser(request, { write = true } = {}) {
  const user = await getCurrentUser();
  if (!user) return { error: jsonError(401, "Please log in again.") };
  if (user.must_change_password) return { error: jsonError(403, "Change your temporary password first.", { code: "must_change" }) };
  if (write && !(await verifyCsrfToken(request.headers.get(CSRF_HEADER)))) {
    return { error: jsonError(403, "Your session changed. Reload the page and try again.", { code: "csrf" }) };
  }
  return { user };
}

// Request body as JSON: { data } or { error: <Response> } (413 too big, 400 not JSON).
export async function readJsonBody(request, max = 100_000) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > max) return { error: jsonError(413, "That's too much data to save at once.") };
  try {
    const text = await request.text();
    if (text.length > max) return { error: jsonError(413, "That's too much data to save at once.") };
    return { data: JSON.parse(text) };
  } catch {
    return { error: jsonError(400, "The request wasn't valid. Reload the page and try again.") };
  }
}

// Older helper: the parsed body, or null.
export async function readJson(request) {
  const { data, error } = await readJsonBody(request);
  return error ? null : data;
}
