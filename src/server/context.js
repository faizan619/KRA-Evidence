import "server-only";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/session";
import { loadUserKra } from "@/server/kra";
import { kraYearOf, todayIso } from "@/lib/forms";

// Everything most pages need: the user, the current KRA year and their KRA.
// Someone without a KRA yet is sent to set it up first, unless the page
// passes allowNoKra (then kra is null), e.g. an admin with no KRA of their
// own looking at someone else's dashboard.
export async function pageContext({ allowNoKra = false, ...options } = {}) {
  const user = await requireUser(options);
  const year = kraYearOf(todayIso());
  const kra = await loadUserKra(user.id, year);
  if (!kra && !allowNoKra) redirect("/my-kra");
  return { user, year, kra: kra ?? null };
}
