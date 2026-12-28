"use server";
import { redirect } from "next/navigation";
import { query, queryOne } from "@/server/db";
import { requireUser, destroyAllSessionsFor, rotateSession, countOtherSessions } from "@/server/session";
import { verifyCsrf, CSRF_ERROR } from "@/server/csrf";
import { hashPassword, verifyPassword, newPasswordProblem, MAX_PASSWORD_LENGTH } from "@/server/password";
import { hit, clearAfterSuccess, waitMessage } from "@/server/rateLimit";

export async function changePassword(_prev, formData) {
  if (!(await verifyCsrf(formData))) return CSRF_ERROR;
  const user = await requireUser({ allowPasswordChange: true });
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (!current) return { ok: false, field: "current", error: "Enter your current password." };
  const problem = newPasswordProblem(next, user.email);
  if (problem) return { ok: false, field: "next", error: problem };
  if (next !== confirm) return { ok: false, field: "confirm", error: "The two new passwords don't match." };
  if (current === next) return { ok: false, field: "next", error: "Pick a password different from the current one." };
  const wrong = { ok: false, field: "current", error: "Current password is wrong." };
  if (current.length > MAX_PASSWORD_LENGTH) return wrong;

  // Limit guesses of the current password (someone holding an unlocked phone
  // must not be able to try passwords forever). Counted before checking.
  const checks = [["login", `pwchange:${user.id}`]];
  const wait = await hit(checks);
  if (wait) return { ok: false, field: "current", error: waitMessage(wait) };

  const row = await queryOne("SELECT password_hash FROM users WHERE id = ?", [user.id]);
  if (!row || !(await verifyPassword(current, row.password_hash))) return wrong;
  await clearAfterSuccess(checks);

  await query("UPDATE users SET password_hash = ?, must_change_password = FALSE WHERE id = ?", [await hashPassword(next), user.id]);
  await destroyAllSessionsFor(user.id, true); // sign out other devices
  await rotateSession(user.id); // and give this device a fresh session token
  if (user.must_change_password) redirect("/dashboard");
  return { ok: true, message: "Password changed. Other devices were signed out." };
}

// Signs out every other phone or browser of this user; this one stays logged in.
export async function signOutOtherDevices(formData) {
  const user = await requireUser({ allowPasswordChange: true });
  if (!(await verifyCsrf(formData))) redirect("/account?signedout=expired");
  const live = await countOtherSessions(user.id);
  await destroyAllSessionsFor(user.id, true);
  redirect(`/account?signedout=${live}`);
}
