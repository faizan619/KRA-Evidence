import { requireUser } from "@/server/session";
import PageHeader from "@/components/PageHeader";
import PresetEditor from "../PresetEditor";

export const metadata = { title: "New preset" };

export default async function NewPreset() {
  await requireUser({ admin: true });
  return (
    <>
      <PageHeader title="New preset" back="/admin/templates" subtitle="Pick how to start: paste a KRA from Excel, or add KRAs and points yourself. Give it a clear name, e.g. the role." />
      <PresetEditor initial={{ name: "", description: "", sections: [] }} />
    </>
  );
}
