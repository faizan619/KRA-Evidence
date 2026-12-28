import ExcelJS from "exceljs";
import { getCurrentUser } from "@/server/session";
import { queryOne } from "@/server/db";
import { loadUserKra } from "@/server/kra";
import { listEntries } from "@/server/entries";
import { coverage } from "@/lib/coverage";
import { FORMS, FORM_KEYS, allowedForms, allowedTypes, kraYearOf, sheetColumns, todayIso, worklogTiming, isHttpUrl } from "@/lib/forms";
import { entryGaps } from "@/lib/gaps";
import { jsonError } from "@/server/api";

export const runtime = "nodejs";

const NAVY = "FF1F3864";
const TONE_FILL = { ok: "FFE2F0D9", warn: "FFFFF2CC", bad: "FFF8D7DA", muted: "FFF2F2F2" };
const border = { style: "thin", color: { argb: "FFD9D9D9" } };
const GAP_FILL = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF2F2" } }; // pale red: missing for the TL
const asDate = (iso) => (iso ? new Date(`${iso}T00:00:00Z`) : null);

// Text that Excel could read as a formula (=, +, -, @, tab, CR at the start)
// gets a leading apostrophe, so it stays text even after editing or saving as
// CSV. "- item" / "+ item" lists (sign followed by a space) are left alone.
const safeText = (v) => (typeof v === "string" && /^(?:[=@\t\r]|[+-](?!\s|$))/.test(v) ? `'${v}` : v);

function styleHeader(row) {
  row.height = 30;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, name: "Arial", size: 10 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = { top: border, bottom: border, left: border, right: border };
  });
}

// Downloads the user's KRA entries as an .xlsx in the same layout as the
// original KRA sheet: a Summary tab plus one tab per form, with dropdowns.
// Admins can export someone else's with ?user=<id>.
export async function GET(request) {
  const me = await getCurrentUser();
  if (!me) return jsonError(401, "Please log in.");
  if (me.must_change_password) return jsonError(403, "Change your temporary password first.");

  let subject = me;
  const requested = new URL(request.url).searchParams.get("user");
  if (requested && me.role === "admin") {
    subject = /^\d{1,15}$/.test(requested) ? await queryOne("SELECT id, name, email FROM users WHERE id = ?", [Number(requested)]) : null;
    if (!subject) return jsonError(404, "User not found.");
  }

  const year = kraYearOf(todayIso());
  const kra = await loadUserKra(subject.id, year);
  if (!kra) {
    if (subject.id === me.id) return Response.redirect(new URL("/my-kra?export=nokra", request.url), 303);
    return jsonError(409, "No KRA assigned.");
  }
  const entries = await listEntries(subject.id, year, { limit: null });
  const cov = coverage(kra, entries);

  const wb = new ExcelJS.Workbook();
  wb.creator = "KRA Tracker";
  wb.created = new Date();

  // ---- Summary
  const sum = wb.addWorksheet("Summary", { views: [{ state: "frozen", ySplit: 6, showGridLines: false }] });
  sum.columns = [{ width: 34 }, { width: 9 }, { width: 70 }, { width: 18 }, { width: 10 }, { width: 11 }, { width: 24 }];
  sum.getCell("A1").value = `KRA ${year} – ${subject.name}`;
  sum.getCell("A1").font = { bold: true, size: 16, color: { argb: NAVY }, name: "Arial" };
  sum.getCell("A2").value = `Template: ${kra.name}`;
  sum.getCell("A3").value = `KPI points covered: ${cov.done} of ${cov.total}   ·   Generated ${todayIso()}`;
  for (const a of ["A2", "A3"]) sum.getCell(a).font = { color: { argb: "FF595959" }, name: "Arial", size: 10 };
  const gapped = entries.filter((e) => entryGaps(e.kind, e.data).length > 0).length;
  if (gapped) {
    sum.getCell("A4").value = `Missing for TL: ${gapped} ${gapped === 1 ? "entry needs" : "entries need"} details (pale red cells in the form sheets)`;
    sum.getCell("A4").font = { bold: true, color: { argb: "FFB91C1C" }, name: "Arial", size: 10 };
  }
  const head = sum.getRow(6);
  head.values = ["KRA", "Weight", "KPI point", "Recorded in", "Entries", "With proof", "Status"];
  styleHeader(head);
  let r = 7;
  for (const section of cov.sections) {
    const first = r;
    for (const point of section.points) {
      const row = sum.getRow(r++);
      row.values = [safeText(section.name), section.weight, safeText(point.text), point.form_key ? FORMS[point.form_key].label : "—", point.rule === "accepted" ? "" : point.status.count, point.rule === "count" ? point.status.withProof : "", point.status.label];
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        cell.font = { name: "Arial", size: 10 };
        cell.alignment = { vertical: "top", wrapText: true, horizontal: col === 2 || col === 5 || col === 6 ? "center" : "left" };
        cell.border = { top: border, bottom: border, left: border, right: border };
      });
      row.getCell(7).fill = { type: "pattern", pattern: "solid", fgColor: { argb: TONE_FILL[point.status.tone] } };
    }
    if (r - 1 > first) { sum.mergeCells(first, 1, r - 1, 1); sum.mergeCells(first, 2, r - 1, 2); }
    sum.getCell(first, 1).font = { bold: true, name: "Arial", size: 10 };
  }

  // ---- One sheet per form (plus forms dropped from the KRA that still have rows)
  const forms = allowedForms(kra.points);
  const sheetKeys = FORM_KEYS.filter((k) => forms.includes(k) || entries.some((e) => e.kind === k));
  for (const key of sheetKeys) {
    const form = FORMS[key];
    const rows = entries.filter((e) => e.kind === key).sort((a, b) => a.entry_date.localeCompare(b.entry_date));
    const ws = wb.addWorksheet(form.label, { views: [{ state: "frozen", ySplit: 1 }] });
    const cols = sheetColumns(key); // same columns as the on-screen sheet
    ws.columns = [...cols.map(({ label, key: k, width }) => ({ header: label, key: k, width })), { header: "Missing for TL", key: "_missing", width: 30 }];
    styleHeader(ws.getRow(1));

    const gapKeysByRow = []; // per data row, the keys missing for the TL
    for (const e of rows) {
      const values = {};
      for (const c of cols) {
        if (!c.field) continue;
        const v = e.data[c.key] ?? "";
        values[c.key] = c.field.type === "date" ? asDate(v) : isHttpUrl(v) ? { text: v, hyperlink: v } : safeText(v);
      }
      if (key === "worklog") {
        const t = worklogTiming(e.data);
        Object.assign(values, { _planned: t.planned ?? "", _taken: t.taken ?? "", _ontime: t.onTime });
      }
      const gaps = entryGaps(key, e.data);
      values._missing = gaps.map((g) => g.label).join(", ");
      const row = ws.addRow(values);
      // Mark each missing cell pale red with a note saying why the TL needs it.
      for (const g of gaps) {
        const at = cols.findIndex((c) => c.key === g.key);
        if (at >= 0) row.getCell(at + 1).note = `Your TL needs this: ${g.why}`;
      }
      gapKeysByRow.push(new Set(gaps.map((g) => g.key)));
    }

    const missingCol = cols.length + 1;
    ws.eachRow((row, n) => {
      if (n === 1) return;
      const gapKeys = gapKeysByRow[n - 2] ?? new Set();
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        const c = cols[col - 1];
        if (col === missingCol) {
          cell.font = { name: "Arial", size: 10, color: { argb: "FFB91C1C" } };
          cell.alignment = { vertical: "top", wrapText: true };
          cell.border = { bottom: border };
          return;
        }
        cell.font = { name: "Arial", size: 10, ...(cell.value?.hyperlink ? { color: { argb: "FF0563C1" }, underline: true } : {}) };
        cell.alignment = { vertical: "top", wrapText: c?.field?.type === "textarea" };
        cell.border = { bottom: border };
        if (c?.field?.type === "date") cell.numFmt = "dd-mmm-yy";
        if (c?.key?.startsWith("_")) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
        else if (c && gapKeys.has(c.key)) cell.fill = GAP_FILL;
      });
      if (key === "worklog") {
        const cell = row.getCell(cols.findIndex((c) => c.key === "_ontime") + 1);
        const tone = cell.value === "On time" ? "ok" : cell.value === "Late" || cell.value === "Overdue" ? "bad" : null;
        if (tone) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TONE_FILL[tone] } };
      }
    });

    // Dropdowns for the select fields, for rows typed into Excel later.
    const lastRow = Math.max(rows.length + 1, 200);
    cols.forEach((c, i) => {
      if (c.field?.type !== "select") return;
      const options = c.key === form.typeField ? allowedTypes(key, kra.points) : c.field.options;
      if (!options.length) return;
      const letter = ws.getColumn(i + 1).letter;
      for (let rr = 2; rr <= lastRow; rr++) {
        ws.getCell(`${letter}${rr}`).dataValidation = { type: "list", allowBlank: true, formulae: [`"${options.join(",")}"`] };
      }
    });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: missingCol } };
  }

  const buffer = await wb.xlsx.writeBuffer();
  // ASCII fallback plus the real (UTF-8) name, so "José" stays "José".
  const fullName = `${subject.name.replace(/[\\/:*?"<>|\u0000-\u001F]+/g, "").trim() || "KRA"} KRA ${year}.xlsx`;
  const asciiName = `${subject.name.replace(/[^\w ]+/g, "").trim() || "KRA"} KRA ${year}.xlsx`;
  const encoded = encodeURIComponent(fullName).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(buffer, {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encoded}`,
      "cache-control": "no-store",
    },
  });
}
