import { pageContext } from "@/server/context";
import PageHeader from "@/components/PageHeader";
import Icon from "@/components/Icon";
import ImportForm from "./ImportForm";

export const metadata = { title: "Import from Excel" };

export default async function ImportPage() {
  await pageContext();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Import from Excel" subtitle="Bring in rows from your old KRA sheet, or from an Excel you downloaded here" back="/account" />
      <div className="card mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900">Not sure about the format?</p>
          <p className="text-xs text-gray-600">Download a blank Excel made for your KRA: the right tabs and columns, dropdowns for Type and Status, and a “How to fill this” tab.</p>
        </div>
        <a href="/api/import/template" download className="btn-secondary inline-flex shrink-0 items-center gap-1.5 px-3 py-2 text-sm">
          <Icon name="download" /> Download template
        </a>
      </div>
      <ImportForm />
      <div className="mt-5 rounded-md bg-gray-50 px-4 py-3 text-xs text-gray-600">
        <p className="mb-1 font-semibold text-gray-700">How it works</p>
        <ul className="list-disc space-y-0.5 pl-4">
          <li>Easiest: fill in the template above, or a file you downloaded from a sheet here.</li>
          <li>Tabs are matched by name: Work Logs, Team Guidance (or “Team Guidance or Feedback”), GitHub, Risk &amp; Review (or “Risk Identification &amp; Review”), Code Review, Self Development.</li>
          <li>The header row is found automatically (row 4 in the old KRA sheet, row 1 in our download).</li>
          <li>Dates can be Excel dates or typed as 25/12/2026, 2026-12-25 or 25-Dec-2026.</li>
          <li>All or nothing: if any row needs fixing, nothing is imported until you fix it and check again.</li>
          <li>Rows already here are skipped, so importing the same file twice is safe. Rows you changed in the app since are left as they are.</li>
          <li>Only rows dated in this KRA year (April to March) are imported.</li>
          <li>Auto columns (days planned, on time) are worked out again, not copied.</li>
        </ul>
      </div>
    </div>
  );
}
