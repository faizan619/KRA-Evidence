"use server";
import { redirect } from "next/navigation";
import { queryOne, query } from "@/server/db";
import { verifyPassword, verifyAgainstDummy, needsRehash, hashPassword, MAX_PASSWORD_LENGTH } from "@/server/password";
import { createSession, destroySession, safeNextPath } from "@/server/session";
import { verifyCsrf, rotateCsrfToken, CSRF_ERROR } from "@/server/csrf";
import { loginChecks, hit, clearAfterSuccess, waitMessage } from "@/server/rateLimit";

const MAX_EMAIL_LENGTH = 254;

export async function login(_prev, formData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = safeNextPath(String(formData.get("next") ?? ""));
  const keep = { email: email.slice(0, MAX_EMAIL_LENGTH), next };
  if (!(await verifyCsrf(formData))) return { ...CSRF_ERROR, ...keep };
  if (!email || !password) return { ok: false, error: "Enter your email and password.", ...keep };
  // No account can have these, so refuse them before any database work.
  if (email.length > MAX_EMAIL_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, error: "Wrong email or password.", ...keep };
  }

  // Count the attempt before checking the password, so parallel requests
  // can't get more guesses than the limit.
  const checks = await loginChecks(email);
  const wait = await hit(checks);
  if (wait) return { ok: false, error: waitMessage(wait), ...keep };

  const user = await queryOne("SELECT id, password_hash, is_active FROM users WHERE email = ?", [email]);
  const valid = user ? await verifyPassword(password, user.password_hash) : await verifyAgainstDummy(password);
  if (!valid || !user?.is_active) return { ok: false, error: "Wrong email or password.", ...keep };

  await clearAfterSuccess(checks);
  if (needsRehash(user.password_hash)) {
    await query("UPDATE users SET password_hash = ? WHERE id = ?", [await hashPassword(password), user.id]);
  }
  await createSession(user.id);
  await rotateCsrfToken();
  redirect(next ?? "/dashboard");
}

// Always logs out, even when the page's CSRF token is stale (an old tab, a
// page from the offline cache, after a browser restart). A forged logout can
// only sign someone out, and Next.js already rejects cross-origin actions.
export async function logout() {
  await destroySession();
  await rotateCsrfToken();
  redirect("/login");
}
