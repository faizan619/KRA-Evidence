"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { queryOne } from "@/server/db";
import { requireUser } from "@/server/session";
import { verifyCsrf, CSRF_ERROR } from "@/server/csrf";
import { validateTemplate, saveUserKra, toId } from "@/server/kra";
import { kraYearOf, todayIso } from "@/lib/forms";

// Saves "My KRA". Admins may save someone else's (field user_id).
export async function saveMyKra(_prev, formData) {
  if (!(await verifyCsrf(formData))) return CSRF_ERROR;
  const me = await requireUser();
  let userId = me.id;
  const rawUser = String(formData.get("user_id") ?? "").trim();
  const requested = rawUser ? toId(rawUser) : null;
  if (rawUser && !requested) return { ok: false, error: "User not found." };
  if (requested && requested !== me.id) {
    if (me.role !== "admin") return { ok: false, error: "Not allowed." };
    if (!(await queryOne("SELECT id FROM users WHERE id = ?", [requested]))) return { ok: false, error: "User not found." };
    userId = requested;
  }
  let input;
  try {
    input = JSON.parse(String(formData.get("kra") ?? ""));
  } catch {
    return { ok: false, error: "Could not read the KRA." };
  }
  const owner = await queryOne("SELECT name FROM users WHERE id = ?", [userId]);
  if (!owner) return { ok: false, error: "User not found." };
  const check = validateTemplate({ ...input, name: `${owner.name}'s KRA`.slice(0, 120) });
  if (!check.ok) return check;

  await saveUserKra(userId, kraYearOf(todayIso()), check.value);
  revalidatePath("/", "layout");
  if (formData.get("setup") === "1") redirect("/dashboard");
  redirect(userId === me.id ? "/my-kra?saved=1" : `/my-kra?user=${userId}&saved=1`);
}
