import { notFound } from "next/navigation";
import { pageContext } from "@/server/context";
import { getEntry, projectsOf } from "@/server/entries";
import { FORMS, allowedForms, allowedTypes, duplicateData, isFormKey, isRealDate, todayIso } from "@/lib/forms";
import PageHeader from "@/components/PageHeader";
import EntryForm from "@/components/EntryForm";

export async function generateMetadata({ params }) {
  const { kind } = await params;
  return { title: `New ${FORMS[kind]?.singular.toLowerCase() ?? "entry"}` };
}

// ?from=<id> starts from a copy of that entry ("Duplicate").
// ?date=YYYY-MM-DD pre-fills the main date (e.g. from the calendar's "+").
// ?title=... pre-fills the entry's title field (e.g. a task name sent by the
// Mindful desktop helper when a WorkMate task starts).
export default async function NewEntryPage({ params, searchParams }) {
  const { kind } = await params;
  if (!isFormKey(kind)) notFound();
  const { user, year, kra } = await pageContext();
  if (!allowedForms(kra.points).includes(kind)) notFound();
  const query = (await searchParams) ?? {};
  const from = query.from;
  const date = typeof query.date === "string" && isRealDate(query.date) ? query.date : null;
  const source = typeof from === "string" && /^\d{1,15}$/.test(from) ? await getEntry(user.id, Number(from)) : null;
  const types = allowedTypes(kind, kra.points);
  const copy = source?.kind === kind ? duplicateData(kind, source.data, date ?? todayIso()) : null;
  // A type the KRA no longer uses would only be rejected on Save: let the user pick again.
  const typeField = FORMS[kind].typeField;
  if (copy && typeField && copy[typeField] && !types.includes(copy[typeField])) delete copy[typeField];
  if (copy && date) copy[FORMS[kind].dateField] = date;
  const copyFailed = Boolean(from) && !copy;
  const title = !copy && typeof query.title === "string" ? query.title.trim().slice(0, 500) : "";
  const prefill = title ? duplicateData(kind, { [FORMS[kind].titleField]: title }, date ?? todayIso()) : null;
  if (prefill && kind === "worklog") prefill.status = "In Progress";
  if (prefill && date) prefill[FORMS[kind].dateField] = date;
  const addHref = date ? `/add?date=${date}` : "/add";
  return (
    <>
      <PageHeader
        title={copy ? `Copy of ${FORMS[kind].singular.toLowerCase()}` : `New ${FORMS[kind].singular.toLowerCase()}`}
        subtitle={FORMS[kind].hint}
        back={copy ? `/entries/${kind}/${source.id}` : addHref}
      />
      {copyFailed && <p className="mb-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Couldn&apos;t copy that entry (it was deleted or belongs to another form). Starting a blank one.</p>}
      <EntryForm
        key={copy ? `copy-${source.id}` : `new-${date ?? ""}-${title}`}
        kind={kind}
        types={types}
        projects={await projectsOf(user.id)}
        initial={copy ?? prefill}
        copied={Boolean(copy)}
        prefilled={Boolean(prefill)}
        year={year}
        defaultDate={date}
        cancelHref={copy ? `/entries/${kind}/${source.id}` : addHref}
      />
    </>
  );
}
