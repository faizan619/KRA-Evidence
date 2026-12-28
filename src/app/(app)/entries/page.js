import { redirect } from "next/navigation";
import { pageContext } from "@/server/context";
import { allowedForms } from "@/lib/forms";

// Entries opens the workbook on its first form sheet (Summary is the first tab).
export default async function EntriesPage() {
  const { kra } = await pageContext();
  redirect(`/entries/${allowedForms(kra.points)[0] ?? "summary"}`);
}
