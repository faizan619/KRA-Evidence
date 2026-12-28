import "server-only";
import { cache } from "react";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { query, queryOne } from "@/server/db";
import { SESSION_COOKIE, baseCookieOptions } from "@/server/cookies";

// The cookie holds a random token; the database keeps only its SHA-256.
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days: it's a phone app, stay signed in

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

export async function createSession(userId) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await query("DELETE FROM sessions WHERE user_id = ? AND expires_at < ?", [userId, new Date()]);
  await query("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)", [hashToken(token), userId, expiresAt]);
  (await cookies()).set(SESSION_COOKIE, token, { ...baseCookieOptions, maxAge: SESSION_TTL_SECONDS });
}

export async function destroySession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) await query("DELETE FROM sessions WHERE id = ?", [hashToken(token)]);
  cookieStore.delete(SESSION_COOKIE);
}

export async function destroyAllSessionsFor(userId, exceptCurrent = false) {
  if (!exceptCurrent) return query("DELETE FROM sessions WHERE user_id = ?", [userId]);
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return query("DELETE FROM sessions WHERE user_id = ? AND id <> ?", [userId, token ? hashToken(token) : ""]);
}

// Live sessions of this user other than the current one (other phones/browsers).
export async function countOtherSessions(userId) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const row = await queryOne("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND id <> ? AND expires_at > ?", [
    userId,
    token ? hashToken(token) : "",
    new Date(),
  ]);
  return Number(row?.n ?? 0);
}

// Swaps the current session for a fresh token (e.g. after a password change),
// so a copied old cookie stops working. The user stays logged in.
export async function rotateSession(userId) {
  const old = (await cookies()).get(SESSION_COOKIE)?.value;
  await createSession(userId);
  if (old) await query("DELETE FROM sessions WHERE id = ? AND user_id = ?", [hashToken(old), userId]);
}

// Where to go after logging in: only a same-origin relative path ("/x?y"),
// never "//host", "/\\host", "http:..." or anything with control characters.
export function safeNextPath(value) {
  const next = typeof value === "string" ? value : "";
  if (!next || next.length > 1000) return null;
  if (!next.startsWith("/") || next.includes("//") || next.includes("\\")) return null;
  if (/[\u0000-\u001f\u007f]/.test(next)) return null;
  try {
    const url = new URL(next, "http://local.invalid");
    if (url.origin !== "http://local.invalid") return null;
    if (url.pathname === "/login" || url.pathname.startsWith("/login/") || url.pathname.startsWith("/api/")) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

// The logged-in user, or null. Runs once per request.
export const getCurrentUser = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return queryOne(
    `SELECT u.id, u.name, u.email, u.role, u.must_change_password
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND s.expires_at > ? AND u.is_active = TRUE
      LIMIT 1`,
    [hashToken(token), new Date()]
  );
});

// Top of every protected page and server action.
// { admin: true } also requires the admin role. A user who still has the
// temporary password is sent to change it first (allowPasswordChange skips that).
export async function requireUser({ admin = false, allowPasswordChange = false } = {}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login"); // the path isn't known here; proxy.js adds ?next= when it can
  if (user.must_change_password && !allowPasswordChange) redirect("/account?first=1");
  if (admin && user.role !== "admin") redirect("/dashboard");
  return user;
}
