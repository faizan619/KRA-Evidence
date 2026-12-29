import Link from "next/link";
import { notFound } from "next/navigation";
import { pageContext } from "@/server/context";
import { getEntry, projectsOf } from "@/server/entries";
import { entryHistory } from "@/server/history";
import { FORMS, allowedForms, allowedTypes, isFormKey } from "@/lib/forms";
import PageHeader from "@/components/PageHeader";
import EntryForm from "@/components/EntryForm";
import EntryHistory from "@/components/EntryHistory";
import Icon from "@/components/Icon";

export const metadata = { title: "Edit entry" };

export default async function EditEntryPage({ params, searchParams }) {
  const { kind, id } = await params;
  if (!isFormKey(kind) || !/^\d{1,15}$/.test(id)) notFound();
  const { user, year, kra } = await pageContext();
  // The entry, project names and history load at the same time.
  const [entry, projects, history] = await Promise.all([getEntry(user.id, Number(id)), projectsOf(user.id), entryHistory(user.id, Number(id))]);
  if (!entry || entry.kind !== kind) notFound();
  const fix = (await searchParams)?.fix;
  const fixKey = FORMS[kind].fields.some((f) => f.key === fix) ? fix : null;
  // A form dropped from the KRA has no sheet: go back to the dashboard instead.
  const inKra = allowedForms(kra.points).includes(kind);
  const sheet = inKra ? `/entries/${kind}` : "/dashboard";
  // Opened from "Fill in" on the dashboard: Save and Cancel go back there.
  const back = fixKey ? "/dashboard" : sheet;
  return (
    <>
      <PageHeader
        title={`Edit ${FORMS[kind].singular.toLowerCase()}`}
        back={back}
        actions={
          inKra && (
            <Link href={`/entries/${kind}/new?from=${entry.id}`} className="btn-secondary px-3 py-2 text-sm" title="Start a new entry with the same project, type and description">
              <Icon name="copy" className="h-4 w-4" /> Duplicate
            </Link>
          )
        }
      />
      <EntryForm
        key={entry.id}
        kind={kind}
        types={allowedTypes(kind, kra.points)}
        projects={projects}
        initial={entry.data}
        entryId={entry.id}
        year={year}
        sheetHref={sheet}
        cancelHref={back}
        cancelLabel={fixKey ? "Back to dashboard" : "Cancel"}
        doneHref={fixKey ? "/dashboard?fixed=1" : null}
        fix={fixKey}
      />
      <EntryHistory kind={kind} history={history} userId={user.id} />
    </>
  );
}
