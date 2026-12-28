"use client";
import KraBuilder from "@/components/KraBuilder";
import { saveTemplateAction } from "../actions";

export default function PresetEditor({ initial, id }) {
  return <KraBuilder initial={initial} action={saveTemplateAction} hidden={{ id: id ?? "" }} mode="preset" />;
}
