import "server-only";
import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { CSRF_COOKIE, CSRF_FIELD, csrfCookieOptions, generateToken } from "@/server/cookies";

// Double-submit CSRF protection: proxy.js gives each browser a random httpOnly
// cookie; pages render the same token into forms (field) and fetch calls
// (header). A cross-site page can't read the cookie, so it can't send the token.

export async function getCsrfToken() {
  return (await cookies()).get(CSRF_COOKIE)?.value ?? "";
}

function same(a, b) {
  return typeof a === "string" && typeof b === "string" && a.length > 0 && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export async function verifyCsrf(formData) {
  return same(formData?.get(CSRF_FIELD), (await cookies()).get(CSRF_COOKIE)?.value);
}

export async function verifyCsrfToken(token) {
  return same(token, (await cookies()).get(CSRF_COOKIE)?.value);
}

export async function rotateCsrfToken() {
  (await cookies()).set(CSRF_COOKIE, generateToken(), csrfCookieOptions);
}

export const CSRF_ERROR = { ok: false, error: "Your form expired. Reload the page and try again." };
