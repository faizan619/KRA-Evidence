// Reads rows out of a KRA Excel workbook (an ExcelJS Workbook) into entries.
// Understands both the old KRA sheet (header in row 4) and this app's own
// Excel download (header in row 1). Pure: no database, no file system, so the
// command-line import and the in-app import share it.
import { FORMS, FORM_KEYS, MAX_YEAR, MIN_YEAR, allowedTypes, isRealDate, validateEntry } from "./forms.js";

const norm = (s) => String(s ?? "").split("\n")[0].toLowerCase().replace(/[^a-z0-9]/g, "");

// Sheet name -> form. Old sheet names first, then this app's tab names.
const SHEETS = {
  worklogs: "worklog",
  teamguidanceorfeedback: "team",
  github: "github",
  riskidentificationreview: "risk",
  codereview: "review",
  selfdevelopment: "selfdev",
  ...Object.fromEntries(FORM_KEYS.map((k) => [norm(FORMS[k].label), k])),
};

// Old header text -> field key, where the label differs from the form's.
const ALIASES = {
  worklog: { documentlink: "doc_url", documentationlink: "doc_url", proof: "proof_url", rootcausefix: "root_cause", rootcausefixforissues: "root_cause" },
  team: { guidancementoringordiscussion: "details", proof: "proof_url" },
  github: { repositoryurl: "repo_url" },
  risk: { reviewedorraisedby: "raised_by", proof: "proof_url" },
  review: { assigneddev: "assigned_dev", raiseddate: "raised_date", developerwhowrotethecode: "assigned_dev", reviewtype: "type", proof: "proof_url" },
  selfdev: { benefittocompany: "benefit", proof: "proof_url" },
};

const HEADER_ROWS = 30; // the header must be in the first 30 rows
const isAutoHeader = (text) => /\(auto\)|days planned|days taken|on time/i.test(String(text ?? ""));
const pad = (n) => String(n).padStart(2, "0");
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const HYPERLINK = /HYPERLINK\(\s*"([^"]*)"(?:\s*[,;]\s*"([^"]*)")?/i;

const isoOf = (date) => (Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10));
// Excel stores dates as days since 30 Dec 1899.
const fromSerial = (n) => isoOf(new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5));
const isSerial = (n) => n >= 20000 && n <= 80000;
const flatText = (t) => (t && typeof t === "object" && Array.isArray(t.richText) ? t.richText.map((p) => p.text ?? "").join("") : t == null ? "" : String(t));

// One cell -> { value: string|null, problem?: string }.
// field (optional) is the form field the column maps to: it decides what a
// hyperlink, a number or TRUE/FALSE turns into.
function readCell(raw, field) {
  const v = raw;
  if (v == null || v === "") return { value: null };
  const type = field?.type;
  if (v instanceof Date) return { value: isoOf(v) };
  if (typeof v === "number") return { value: type === "date" && isSerial(v) ? fromSerial(v) : String(v) };
  if (typeof v === "boolean") return { value: type === "link" ? null : v ? "Yes" : "No" };
  // Older exports put an apostrophe before formula-like text ('=1+1): drop it.
  if (typeof v === "string") return { value: v.replace(/^'(?=[=+\-@\t\r])/, "") };
  if (typeof v !== "object") return { value: null };

  if ("error" in v) return { value: null, problem: `the cell shows ${v.error}. Type the value instead, or leave it empty` };

  if ("formula" in v || "sharedFormula" in v) {
    // HYPERLINK("url","text"): the URL for link columns, the text elsewhere.
    const link = typeof v.formula === "string" ? HYPERLINK.exec(v.formula) : null;
    if (link && type === "link") return { value: link[1] || null };
    if (v.result != null && v.result !== "") return readCell(v.result, field);
    if (link) return { value: link[2] || link[1] || null };
    return { value: null };
  }

  if ("hyperlink" in v || "text" in v) {
    const text = flatText(v.text);
    if (type === "link") return { value: v.hyperlink || text || null };
    return { value: text || null };
  }
  if ("richText" in v) return { value: flatText(v) || null };
  return { value: null }; // anything else: never "[object Object]"
}

// Text value of a cell (header text, or a field when field is given).
export function cellValue(cell, field) {
  return readCell(cell.value, field).value;
}

// "12/05/2026", "12-May-2026", "2026-05-12", "46154" -> "2026-05-12".
// Day first (dd/mm), as in India. Anything else is returned unchanged, and
// validateEntry then reports it.
export function normalizeDate(text) {
  const s = String(text).trim();
  let m;
  const out = (y, mo, d) => {
    let year = Number(y);
    if (y.length === 2) year += 2000;
    return `${year}-${pad(Number(mo))}-${pad(Number(d))}`;
  };
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/.exec(s))) return out(m[1], m[2], m[3]);
  if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(s))) return out(m[3], m[2], m[1]);
  if ((m = /^(\d{1,2})(?:st|nd|rd|th)?[-\s/.]*([A-Za-z]{3,9})\.?[-\s/.,]*(\d{4}|\d{2})$/.exec(s))) {
    const month = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (month >= 0) return out(m[3], month + 1, m[1]);
  }
  if ((m = /^([A-Za-z]{3,9})\.?[-\s]+(\d{1,2}),?[-\s]+(\d{4})$/.exec(s))) {
    const month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    if (month >= 0) return out(m[3], month + 1, m[2]);
  }
  if (/^\d{5}(\.\d+)?$/.test(s) && isSerial(Number(s))) return fromSerial(Number(s));
  return s;
}

// "completed" -> "Completed", "issue/bug" -> "Issue / Bug".
const canonicalOption = (options, value) => options.find((o) => norm(o) === norm(value)) ?? value;

function columnsOf(row, kind) {
  const form = FORMS[kind];
  const byLabel = Object.fromEntries(form.fields.map((f) => [norm(f.label), f.key]));
  const columns = {};
  const unknown = [];
  row.eachCell((cell, col) => {
    const text = cellValue(cell);
    if (!text) return;
    const key = ALIASES[kind]?.[norm(text)] ?? byLabel[norm(text)];
    if (key) columns[col] = key;
    else if (!isAutoHeader(text)) unknown.push(String(text).split("\n")[0]);
  });
  return { columns, unknown };
}

// The header is the row (of the first 30) that names the most fields.
function findHeader(ws, kind) {
  let best = { rowNumber: 0, columns: {}, unknown: [] };
  for (let r = 1; r <= Math.min(HEADER_ROWS, ws.rowCount); r++) {
    const found = columnsOf(ws.getRow(r), kind);
    if (Object.keys(found.columns).length > Object.keys(best.columns).length) best = { rowNumber: r, ...found };
  }
  return Object.keys(best.columns).length >= 2 ? best : null;
}

const quote = (s) => `“${String(s).slice(0, 60)}”`;

// Clearer messages than the form's, with the value from the cell.
function explain(kind, key, message, value, types, typed = value) {
  const form = FORMS[kind];
  const field = form.fields.find((f) => f.key === key);
  if (!field || !value) return message;
  if (field.type === "date" && !isRealDate(value)) {
    return `${quote(typed)} isn't a real date. Use dd/mm/yyyy or format the column as Date (years ${MIN_YEAR}–${MAX_YEAR})`;
  }
  if (field.type === "select" && message === "Pick one of the options") {
    if (key === form.typeField && types && field.options.includes(value)) {
      return types.length
        ? `${quote(value)} isn't in your KRA. Allowed: ${types.join(", ")}. Add it in My KRA, or change the cell`
        : `${quote(value)} isn't in your KRA. Add it in My KRA first`;
    }
    const options = key === form.typeField && types ? types : field.options;
    return `${quote(value)} isn't one of the options: ${options.join(", ")}`;
  }
  return message;
}

// Tabs that are part of our own files but hold no entries.
const HELPER_TABS = new Set(["howtofillthis", "summary", "lists", "instructions", "readme"]);
// The tab name the import expects for each form (the form's label).
export const sheetNameFor = (kind) => FORMS[kind].label;

// Tabs with content whose name isn't a KRA form, so they are not imported.
export function skippedSheets(wb) {
  const out = [];
  wb.eachSheet((ws) => {
    const name = norm(ws.name);
    if (!SHEETS[name] && !HELPER_TABS.has(name) && ws.state === "visible" && ws.actualRowCount > 0) out.push(ws.name);
  });
  return out;
}

// -> [{ kind, sheet, unknown: [header], headerMissing?, rows: [{ row, data, errors }] }]
// data is cleaned (validateEntry) when errors is null.
// points = the user's KPI points, which decide the allowed Type options.
// headerMissing: the tab name is a KRA form, but no header row was found.
export function readWorkbook(wb, points) {
  const out = [];
  wb.eachSheet((ws) => {
    const kind = SHEETS[norm(ws.name)];
    if (!kind) return;
    const header = findHeader(ws, kind);
    if (!header) {
      out.push({ kind, sheet: ws.name, unknown: [], headerMissing: true, rows: [] });
      return;
    }
    const form = FORMS[kind];
    const fieldOf = Object.fromEntries(form.fields.map((f) => [f.key, f]));
    const types = form.typeField ? allowedTypes(kind, points) : null;
    const rows = [];
    ws.eachRow((wsRow, r) => {
      if (r <= header.rowNumber) return;
      const data = {};
      const cellProblems = {};
      const typedText = {};
      let typed = 0;
      wsRow.eachCell((cell, col) => {
        const key = header.columns[col];
        if (!key) return;
        const field = fieldOf[key];
        const { value, problem } = readCell(cell.value, field);
        // A cell covered by a merge repeats the value above; it doesn't make
        // an otherwise empty row count as typed.
        const mergedCopy = cell.isMerged && cell.master && cell.master.address !== cell.address;
        if (problem) {
          cellProblems[key] = problem;
          if (!mergedCopy) typed++;
          return;
        }
        if (value === null || !value.trim()) return;
        let text = value.trim();
        typedText[key] = text;
        if (field.type === "date") text = normalizeDate(text);
        if (field.type === "select") text = canonicalOption(field.options, text);
        data[key] = text;
        if (!mergedCopy) typed++;
      });
      if (!typed) return;
      const check = validateEntry(kind, data, types);
      const errors = check.ok ? {} : Object.fromEntries(Object.entries(check.errors).map(([k, msg]) => [k, explain(kind, k, msg, data[k], types, typedText[k])]));
      Object.assign(errors, cellProblems);
      const bad = Object.keys(errors).length > 0;
      rows.push({ row: r, data: bad ? data : check.data, errors: bad ? errors : null });
    });
    out.push({ kind, sheet: ws.name, unknown: header.unknown, rows });
  });
  return out;
}

// "Project is required" style messages, with the field label in front when the
// message doesn't already say which field it is.
export function describeErrors(kind, errors) {
  const form = FORMS[kind];
  return Object.entries(errors).map(([key, msg]) => {
    const label = form.fields.find((f) => f.key === key)?.label ?? key;
    return msg.startsWith(label) ? msg : `${label}: ${msg}`;
  });
}

// Same key for the same entry data, whatever the key order.
export function fingerprint(kind, data) {
  return `${kind}|${JSON.stringify(Object.keys(data).sort().map((k) => [k, data[k]]))}`;
}

// A looser key: the same kind, main date, title and project. Used to spot a
// row that is already here but was changed in the app since.
export function looseKey(kind, data) {
  const form = FORMS[kind];
  const text = (v) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return `${kind}|${text(data[form.dateField])}|${text(data[form.titleField])}|${text(data.project)}`;
}
