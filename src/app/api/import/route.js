import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { apiUser, jsonError } from "@/server/api";
import { loadUserKra } from "@/server/kra";
import { importEntries } from "@/server/entries";
import { json, pool, query } from "@/server/db";
import { FORMS, allowedForms, allowedTypes, kraYearOf, kraYearRange, todayIso, validateEntry } from "@/lib/forms";
import { entryGaps } from "@/lib/gaps";
import { describeErrors, fingerprint, looseKey, readWorkbook, sheetNameFor, skippedSheets } from "@/lib/excelImport";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 1000;
const SHOW_PROBLEMS = 30;
const TOO_BIG = "That file is over 5 MB. Remove pictures or extra sheets and try again.";
const FAILED = "The import failed. Nothing was saved. Please try again.";

// One import at a time per user, across every server process. importEntries
// also locks the user row, but on TiDB a transaction reads from the moment it
// began, so a second import that waited for that lock still wouldn't see the
// first one's rows. Waiting here, before its transaction starts, fixes that.
// -> the work's result, or null if another import kept the lock too long.
async function oneImportAtATime(userId, work) {
  let connection = null;
  try {
    connection = await pool.getConnection();
    const [[row]] = await connection.query("SELECT GET_LOCK(?, 30) AS got", [`kra-import:${userId}`]);
    if (Number(row?.got) !== 1) {
      connection.release();
      return null;
    }
  } catch (error) {
    // No named locks on this database: carry on with the row lock only.
    console.warn("Import lock unavailable:", error?.message);
    connection?.release();
    return work();
  }
  try {
    return await work();
  } finally {
    await connection.query("SELECT RELEASE_LOCK(?)", [`kra-import:${userId}`]).then(() => connection.release(), () => connection.destroy());
  }
}

const longDate = (iso) => {
  const [y, m, d] = iso.split("-");
  return `${d} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m) - 1]} ${y}`;
};

// Import from Excel, in two steps from the same form:
//   commit=0  check the file and say what would be imported (nothing saved)
//   commit=1  save the new rows, all or nothing
// Every row must pass the checks before anything is saved. Rows already in the
// app are skipped, so a second run (or two tabs at once) never doubles them.
export async function POST(request) {
  try {
    return await handle(request);
  } catch (error) {
    console.error("Import failed:", error?.message);
    return jsonError(500, FAILED);
  }
}

async function handle(request) {
  const { user, error } = await apiUser(request);
  if (error) return error;

  // Checked before reading the body: a very big upload is cut off on the way
  // in and would otherwise look like "no file".
  if (Number(request.headers.get("content-length") || 0) > MAX_BYTES + 64 * 1024) return jsonError(413, TOO_BIG);

  let file, commit;
  try {
    const form = await request.formData();
    file = form.get("file");
    commit = ["1", "true"].includes(String(form.get("commit")));
  } catch {
    return jsonError(400, "Choose an Excel file first.");
  }
  if (!file || typeof file === "string") return jsonError(400, "Choose an Excel file first.");
  if (file.size > MAX_BYTES) return jsonError(413, TOO_BIG);
  if (!/\.xlsx$/i.test(file.name ?? "")) return jsonError(400, "Only .xlsx files can be imported. In Excel: File > Save As > Excel Workbook (.xlsx).");

  const year = kraYearOf(todayIso());
  const kra = await loadUserKra(user.id, year);
  if (!kra) return jsonError(409, "Set up your KRA first, then import.");
  const forms = allowedForms(kra.points);
  const range = kraYearRange(year);

  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(Buffer.from(await file.arrayBuffer()));
  } catch {
    return jsonError(400, "Couldn't read this file. Open it in Excel, save it as .xlsx and try again.");
  }

  const sheets = readWorkbook(wb, kra.points);
  const skipped = skippedSheets(wb);
  if (sheets.length === 0) {
    const expected = forms.map((k) => `“${sheetNameFor(k)}”`).join(", ");
    const found = skipped.length ? ` This file has ${skipped.map((n) => `“${n}”`).join(", ")}.` : "";
    return jsonError(422, `No KRA sheets found. Name each tab after a form: ${expected}.${found} Or download the template from this page and copy your rows into it.`, { skipped });
  }
  if (sheets.every((s) => s.headerMissing)) {
    const names = sheets.map((s) => `“${s.sheet}”`).join(", ");
    return jsonError(422, `Found ${names}, but no header row in the first 30 rows. The header needs column names like Project, Description and Start date.`);
  }
  const totalRows = sheets.reduce((n, s) => n + (forms.includes(s.kind) ? s.rows.length : 0), 0);
  if (totalRows > MAX_ROWS) return jsonError(413, `This file has ${totalRows} rows; import up to ${MAX_ROWS} at a time (split it into two files).`);

  // What is already here: exact copies, and rows changed in the app since.
  const existing = await query("SELECT kind, data FROM entries WHERE user_id = ?", [user.id]);
  const seen = new Set();
  const loose = new Set();
  for (const e of existing) {
    const data = json(e.data) ?? {};
    seen.add(fingerprint(e.kind, data));
    loose.add(looseKey(e.kind, data));
  }

  const firstRow = new Map(); // fingerprint -> "sheet row" of its first copy in this file
  const report = [];
  for (const sheet of sheets) {
    const inKra = forms.includes(sheet.kind);
    const form = FORMS[sheet.kind];
    const types = form.typeField ? allowedTypes(sheet.kind, kra.points) : null;
    const r = {
      kind: sheet.kind, label: form.label, sheet: sheet.sheet, inKra, headerMissing: Boolean(sheet.headerMissing), unknown: sheet.unknown,
      found: sheet.rows.length, ready: 0, duplicate: 0, changed: 0, repeated: 0, otherYear: 0, imported: 0,
      problems: [], notes: [], toSave: [],
    };
    report.push(r);
    if (!inKra) continue;
    for (const row of sheet.rows) {
      // Checked again here (form rules + the Types in this user's KRA).
      const check = row.errors ? null : validateEntry(sheet.kind, row.data, types);
      if (!check?.ok) {
        r.problems.push({ row: row.row, messages: describeErrors(sheet.kind, row.errors ?? check.errors) });
        continue;
      }
      const data = check.data;
      const date = data[form.dateField];
      if (date < range.from || date > range.to) {
        r.otherYear++;
        r.notes.push({ row: row.row, text: `Dated ${longDate(date)}, outside your KRA year ${year} (${longDate(range.from)} – ${longDate(range.to)}). Left out.` });
        continue;
      }
      const key = fingerprint(sheet.kind, data);
      if (firstRow.has(key)) {
        r.repeated++;
        r.notes.push({ row: row.row, text: `Same as ${firstRow.get(key)} in this file. Imported once.` });
        continue;
      }
      firstRow.set(key, sheets.length > 1 ? `row ${row.row} of “${sheet.sheet}”` : `row ${row.row}`);
      if (seen.has(key)) { r.duplicate++; continue; }
      if (loose.has(looseKey(sheet.kind, data))) {
        r.changed++;
        r.notes.push({ row: row.row, text: "Already here, changed in the app since. Left as it is in the app." });
        continue;
      }
      r.ready++;
      r.toSave.push({ kind: sheet.kind, data });
    }
  }

  const problemCount = report.reduce((n, r) => n + r.problems.length, 0);
  const ready = report.reduce((n, r) => n + r.ready, 0);
  const out = (extra = {}) => ({
    committed: false,
    ready,
    problemCount,
    imported: 0,
    year,
    sheets: report.map((r) => ({
      kind: r.kind, label: r.label, sheet: r.sheet, inKra: r.inKra, headerMissing: r.headerMissing, unknown: r.unknown,
      found: r.found, ready: r.ready, duplicate: r.duplicate, changed: r.changed, repeated: r.repeated, otherYear: r.otherYear, imported: r.imported,
      problemCount: r.problems.length,
      problems: r.problems.slice(0, SHOW_PROBLEMS),
      notes: r.notes.slice(0, SHOW_PROBLEMS),
      noteCount: r.notes.length,
    })),
    skipped,
    ...extra,
  });

  if (!commit) return NextResponse.json({ ok: true, ...out() });

  // All or nothing: one bad row and nothing is saved.
  if (problemCount > 0) {
    return NextResponse.json(
      { ok: false, error: `Nothing was imported: ${problemCount} row${problemCount === 1 ? " needs" : "s need"} fixing first. Fix ${problemCount === 1 ? "it" : "them"} in Excel and check again.`, ...out() },
      { status: 422 }
    );
  }

  const rows = report.flatMap((r) => r.toSave);
  let result = { imported: 0, skipped: 0 };
  if (rows.length) {
    try {
      result = await oneImportAtATime(user.id, () => importEntries(user.id, rows));
      if (!result) return jsonError(409, "Another import of yours is still running. Nothing was saved from this one. Wait a minute, then check the file again.", out());
    } catch (error) {
      console.error("importEntries failed:", error?.message);
      return jsonError(500, FAILED, out());
    }
  }

  // Rows another import saved a moment ago are skipped inside the lock; spread
  // the imported count back over the sheets in order.
  let left = result.imported;
  for (const r of report) {
    r.imported = Math.min(r.toSave.length, left);
    left -= r.imported;
    r.duplicate += r.toSave.length - r.imported;
  }

  // Imported rows your TL will still ask about (the red "missing" list).
  const missing = report
    .filter((r) => r.imported > 0)
    .map((r) => ({ kind: r.kind, label: r.label, count: r.toSave.filter((row) => entryGaps(r.kind, row.data).length > 0).length }))
    .filter((m) => m.count > 0);

  return NextResponse.json({ ok: true, ...out({ committed: true, imported: result.imported, skipped: result.skipped, missing }) });
}
