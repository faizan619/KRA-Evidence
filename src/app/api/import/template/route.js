import ExcelJS from "exceljs";
import { getCurrentUser } from "@/server/session";
import { loadUserKra } from "@/server/kra";
import { jsonError } from "@/server/api";
import { FORMS, LIMITS, allowedForms, allowedTypes, kraYearOf, todayIso } from "@/lib/forms";
import { tlFields } from "@/lib/gaps";
import { sheetNameFor } from "@/lib/excelImport";

export const runtime = "nodejs";

// A blank Excel template for "Import from Excel", made for the signed-in
// user's KRA: one tab per form (named the way the import expects), a header
// row the import recognises, dropdowns for the choice columns, date cells, and
// a "How to fill this" tab. Rows typed into it import as they are.

const NAVY = "FF1F3864";
const RED = "FFC00000";
const ROWS = 500; // rows that get dropdowns and date formatting
const thin = { style: "thin", color: { argb: "FFD9D9D9" } };

const WHAT = {
  project: "Project name",
  text: "Short text",
  textarea: "Text (can be long)",
  link: "A link (https://…)",
  date: "A date, e.g. 15-04-2026",
  select: "Pick from the list",
};

// Column letter for a 1-based index (1 -> A, 27 -> AA).
function letter(n) {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "Please log in.");
  if (user.must_change_password) return jsonError(403, "Change your temporary password first.");
  const kra = await loadUserKra(user.id, kraYearOf(todayIso()));
  if (!kra) return jsonError(409, "No KRA is assigned to you yet, so there is nothing to import into.");

  const forms = allowedForms(kra.points);
  const wb = new ExcelJS.Workbook();
  wb.creator = "KRA Tracker";
  wb.created = new Date();

  const guide = wb.addWorksheet("How to fill this", { properties: { tabColor: { argb: NAVY } } });
  // Dropdown values live on a hidden tab, so long lists work and nothing breaks on commas.
  const lists = wb.addWorksheet("Lists", { state: "veryHidden" });
  let listCol = 0;
  const listRange = (values) => {
    listCol += 1;
    values.forEach((v, i) => { lists.getCell(i + 1, listCol).value = v; });
    const col = letter(listCol);
    return `Lists!$${col}$1:$${col}$${Math.max(values.length, 1)}`;
  };

  const guideRows = [];
  for (const kind of forms) {
    const form = FORMS[kind];
    const tl = new Set(tlFields(kind));
    const ws = wb.addWorksheet(sheetNameFor(kind), {
      properties: { tabColor: { argb: form.color.replace("#", "FF") } },
      views: [{ state: "frozen", ySplit: 1 }],
    });

    ws.columns = form.fields.map((f) => ({
      key: f.key,
      width: f.type === "textarea" ? 40 : f.type === "link" ? 32 : f.type === "date" ? 16 : 22,
    }));

    // Header: the import reads the first line; the second line is a hint for people.
    const header = ws.getRow(1);
    form.fields.forEach((f, i) => {
      const notes = [f.required ? "Required" : null, tl.has(f.key) ? "TL checks" : null, f.type === "date" ? "dd-mm-yyyy" : null].filter(Boolean);
      const cell = header.getCell(i + 1);
      cell.value = notes.length ? `${f.label}${f.required ? " *" : ""}\n${notes.join(" · ")}` : f.label;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, name: "Arial", size: 10 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: f.required ? RED : NAVY } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      cell.border = { top: thin, bottom: thin, left: thin, right: thin };
    });
    header.height = 34;

    form.fields.forEach((f, i) => {
      const col = letter(i + 1);
      let validation = null;
      if (f.type === "select") {
        const options = f.key === form.typeField ? allowedTypes(kind, kra.points) : f.options;
        validation = {
          type: "list", allowBlank: !f.required, formulae: [listRange(options)],
          showErrorMessage: true, errorStyle: "warning", errorTitle: f.label, error: `Pick one of: ${options.join(", ")}`,
        };
      } else if (f.type === "date") {
        validation = {
          type: "date", operator: "between", allowBlank: true, formulae: [new Date(Date.UTC(2000, 0, 1)), new Date(Date.UTC(2100, 11, 31))],
          showErrorMessage: true, errorStyle: "warning", errorTitle: f.label, error: "Type a date, for example 15-04-2026.",
        };
      } else if (LIMITS[f.type]) {
        validation = {
          type: "textLength", operator: "lessThanOrEqual", allowBlank: true, formulae: [LIMITS[f.type]],
          showErrorMessage: true, errorStyle: "warning", errorTitle: f.label, error: `Keep it under ${LIMITS[f.type]} characters.`,
        };
      }
      for (let r = 2; r <= ROWS + 1; r++) {
        const cell = ws.getCell(`${col}${r}`);
        if (validation) cell.dataValidation = validation;
        if (f.type === "date") cell.numFmt = "dd-mm-yyyy";
        if (f.type === "textarea") cell.alignment = { wrapText: true, vertical: "top" };
      }
    });

    guideRows.push({ form, kind, tl });
  }

  // ---- "How to fill this" ----
  guide.columns = [{ width: 30 }, { width: 12 }, { width: 14 }, { width: 70 }];
  guide.getCell("A1").value = "KRA import template";
  guide.getCell("A1").font = { bold: true, size: 16, color: { argb: NAVY } };
  const intro = [
    `Made for ${user.name}'s KRA (${kraYearOf(todayIso())}). Fill one row per entry on each form's tab, then import this file on the "Import from Excel" page.`,
    "Keep the tab names and the header row as they are. You can leave tabs empty. Columns with a red header are required.",
    "Type, Status and other choice columns have a dropdown: pick from it. Dates can be typed like 15-04-2026.",
    "Only entries dated in the current KRA year (April to March) are imported. Nothing is saved until every row is OK.",
  ];
  intro.forEach((text, i) => {
    const cell = guide.getCell(`A${i + 3}`);
    cell.value = text;
    guide.mergeCells(`A${i + 3}:D${i + 3}`);
    cell.alignment = { wrapText: true, vertical: "top" };
    guide.getRow(i + 3).height = 30;
  });

  let r = intro.length + 4;
  for (const { form, kind, tl } of guideRows) {
    r += 1;
    const title = guide.getCell(`A${r}`);
    title.value = `Tab "${sheetNameFor(kind)}": ${form.hint}`;
    title.font = { bold: true, size: 12, color: { argb: NAVY } };
    guide.mergeCells(`A${r}:D${r}`);
    r += 1;
    const head = guide.getRow(r);
    head.values = ["Column", "Required", "TL checks", "What to write"];
    head.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    });
    for (const f of form.fields) {
      r += 1;
      const options = f.type === "select" ? (f.key === form.typeField ? allowedTypes(kind, kra.points) : f.options) : null;
      const row = guide.getRow(r);
      row.values = [f.label, f.required ? "Yes" : "", tl.has(f.key) ? "Yes" : "", options ? `One of: ${options.join(", ")}` : WHAT[f.type] ?? ""];
      row.getCell(4).alignment = { wrapText: true };
      if (f.required) row.getCell(2).font = { bold: true, color: { argb: RED } };
    }
    r += 1;
  }

  const buffer = await wb.xlsx.writeBuffer();
  const name = "KRA import template.xlsx";
  return new Response(buffer, {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="KRA-import-template.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "no-store",
    },
  });
}
