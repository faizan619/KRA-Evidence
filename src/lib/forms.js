// The six forms (same as the tabs of the KRA Excel sheet). Shared by the
// browser and the server: one place defines every field, its label, its
// dropdown options and which fields show first on a phone (`main`).
//
// Field types:
//   project   text with suggestions from the user's earlier projects
//   text      one line
//   textarea  several lines
//   date      yyyy-mm-dd
//   select    one of `options`
//   link      a URL or a short reference (file name, mail subject)
// `help` is an optional one-line hint shown under the field.

export const FORM_KEYS = ["worklog", "team", "github", "risk", "review", "selfdev"];

export const FORMS = {
  worklog: {
    key: "worklog",
    label: "Work Logs",
    singular: "Work log",
    hint: "Tasks, features and issues with their timelines",
    color: "#2563eb",
    dateField: "start_date",
    typeField: "type",
    statusField: "status",
    titleField: "description",
    proofFields: ["proof_url", "doc_url"],
    fields: [
      { key: "project", label: "Project", type: "project", required: true, main: true },
      { key: "type", label: "Type", type: "select", required: true, main: true, options: ["Task", "Complex Feature", "Issue / Bug", "Architecture Design"] },
      { key: "description", label: "Description", type: "textarea", required: true, main: true, placeholder: "What was the task?" },
      { key: "start_date", label: "Start date", type: "date", required: true, main: true, defaultToday: true },
      { key: "expected_end", label: "Expected end date", type: "date", main: true, help: "When it's due. Used to check if you finished on time." },
      { key: "status", label: "Status", type: "select", required: true, main: true, options: ["Not Started", "In Progress", "Completed", "On Hold", "Delayed"], default: "In Progress" },
      { key: "actual_end", label: "Actual end date", type: "date", main: true, help: "Fill in when it's finished (set for you when you pick Completed)." },
      { key: "assigned_by", label: "Assigned or approved by", type: "text" },
      { key: "end_approved_by", label: "End date approved by", type: "text" },
      { key: "impact", label: "Impact / modules affected", type: "textarea" },
      { key: "root_cause", label: "Root cause & fix (for issues)", type: "textarea" },
      { key: "bug_in_prod", label: "Bug in production", type: "select", options: ["No", "Yes"], default: "No", help: "Yes only if this work caused a bug in production." },
      { key: "proof_url", label: "Proof", type: "link", placeholder: "Link or mail subject" },
      { key: "doc_url", label: "Documentation link", type: "link", placeholder: "Link or file name" },
    ],
  },
  team: {
    key: "team",
    label: "Team Guidance",
    singular: "Guidance / feedback",
    hint: "Mentoring, feedback, knowledge sharing, cross-team work",
    color: "#7c3aed",
    dateField: "given_date",
    typeField: "type",
    statusField: null,
    titleField: "details",
    proofFields: ["proof_url"],
    fields: [
      { key: "type", label: "Type", type: "select", required: true, main: true, options: ["Guide Junior", "Constructive Feedback", "Knowledge Sharing", "Cross-Functional"] },
      { key: "project", label: "Project", type: "project", main: true },
      { key: "details", label: "Guidance, mentoring or discussion", type: "textarea", required: true, main: true },
      { key: "given_to", label: "Given to", type: "text", main: true, help: "The person or team you helped" },
      { key: "given_date", label: "Given date", type: "date", required: true, main: true, defaultToday: true },
      { key: "task", label: "Task", type: "text" },
      { key: "end_date", label: "End date", type: "date" },
      { key: "outcome", label: "Outcome", type: "textarea" },
      { key: "proof_url", label: "Proof", type: "link", placeholder: "Mail subject, PPT link…" },
    ],
  },
  github: {
    key: "github",
    label: "GitHub",
    singular: "Repository",
    hint: "Repositories you worked on",
    color: "#0f766e",
    dateField: "start_date",
    typeField: null,
    statusField: null,
    titleField: "repo_name",
    proofFields: ["repo_url"],
    fields: [
      { key: "project", label: "Project", type: "project", main: true },
      { key: "repo_name", label: "Repository name", type: "text", required: true, main: true },
      { key: "repo_url", label: "Repository URL", type: "link", main: true, placeholder: "https://github.com/…" },
      { key: "start_date", label: "Start date", type: "date", required: true, main: true, defaultToday: true },
      { key: "end_date", label: "End date", type: "date", main: true },
      { key: "approved_by", label: "Approved by", type: "text" },
    ],
  },
  risk: {
    key: "risk",
    label: "Risk & Review",
    singular: "Risk / security / testing item",
    hint: "Early risks, security fixes, unit testing",
    color: "#dc2626",
    dateField: "start_date",
    typeField: "type",
    statusField: "result",
    titleField: "description",
    proofFields: ["proof_url"],
    fields: [
      { key: "type", label: "Type", type: "select", required: true, main: true, options: ["Early Risk Identification", "Security / Vulnerability Prevention", "Unit Testing"] },
      { key: "project", label: "Project", type: "project", main: true },
      { key: "description", label: "Description", type: "textarea", required: true, main: true },
      { key: "severity", label: "Severity", type: "select", main: true, options: ["High", "Medium", "Low"], default: "Medium" },
      { key: "result", label: "Result", type: "select", required: true, main: true, options: ["Open", "Fixed", "Approved", "Issue Not Found"], default: "Open" },
      { key: "start_date", label: "Start date", type: "date", required: true, main: true, defaultToday: true },
      { key: "action", label: "Action taken", type: "textarea" },
      { key: "raised_by", label: "Reviewed or raised by", type: "text" },
      { key: "end_date", label: "End date", type: "date" },
      { key: "proof_url", label: "Proof", type: "link" },
    ],
  },
  review: {
    key: "review",
    label: "Code Review",
    singular: "Code review",
    hint: "Reviews you did, and reviews of your code",
    color: "#ea580c",
    dateField: "raised_date",
    typeField: "type",
    statusField: "fix_status",
    titleField: "description",
    proofFields: ["proof_url"],
    fields: [
      { key: "type", label: "Review type", type: "select", required: true, main: true, options: ["Reviewed others' code", "My code was reviewed"] },
      { key: "project", label: "Project", type: "project", main: true },
      { key: "module", label: "Module", type: "text", main: true },
      { key: "description", label: "Review comment", type: "textarea", required: true, main: true, placeholder: "What was found, or 'No issues found'" },
      { key: "raised_date", label: "Review date", type: "date", required: true, main: true, defaultToday: true },
      { key: "assigned_dev", label: "Developer (who wrote the code)", type: "text", main: true },
      { key: "fix_status", label: "Fix status", type: "select", required: true, main: true, options: ["Open", "In Progress", "Fixed", "Not Required"], default: "Open" },
      { key: "reviewer", label: "Reviewed by", type: "text" },
      { key: "fix_date", label: "Fix date", type: "date" },
      { key: "verified_by", label: "Verified by", type: "text" },
      { key: "verified_on", label: "Verified on", type: "date" },
      { key: "proof_url", label: "Proof", type: "link" },
    ],
  },
  selfdev: {
    key: "selfdev",
    label: "Self Development",
    singular: "Learning / idea",
    hint: "Learning, improvement and automation ideas",
    color: "#ca8a04",
    dateField: "date",
    typeField: "type",
    statusField: "status",
    titleField: "title",
    proofFields: ["proof_url"],
    fields: [
      { key: "date", label: "Date", type: "date", required: true, main: true, defaultToday: true },
      { key: "type", label: "Type", type: "select", required: true, main: true, options: ["Learning", "Improvement", "Automation"] },
      { key: "title", label: "Title", type: "text", required: true, main: true },
      { key: "status", label: "Status", type: "select", required: true, main: true, options: ["Not Started", "In Progress", "Completed", "Suggested", "Approved", "Rejected", "Implemented"], default: "In Progress" },
      { key: "reason", label: "Reason", type: "textarea" },
      { key: "benefit", label: "Benefit to company", type: "textarea" },
      { key: "completed_on", label: "Completed on", type: "date" },
      { key: "told_tl_on", label: "Told TL on", type: "date", help: "For ideas: when you shared it with your TL" },
      { key: "proof_url", label: "Proof", type: "link", placeholder: "Certificate, notes, mail…" },
    ],
  },
};

export const LIMITS = { text: 200, textarea: 2000, link: 500, project: 120 };

// Dates the app accepts: real calendar days (no 30 Feb) in a sane range.
export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;
export function isRealDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  if (year < MIN_YEAR || year > MAX_YEAR) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

// Invisible control and text-direction characters are removed from input
// (they can hide or reorder text). Newlines and tabs stay.
const HIDDEN_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

// Date fields that can't be earlier than the form's main date.
const AFTER_MAIN_DATE = {
  worklog: ["expected_end", "actual_end"],
  team: ["end_date"],
  github: ["end_date"],
  risk: ["end_date"],
  review: ["fix_date", "verified_on"],
  selfdev: ["completed_on"],
};

export const isFormKey = (key) => typeof key === "string" && Object.hasOwn(FORMS, key);

// Only http(s) links are ever rendered as clickable.
export const isHttpUrl = (value) => typeof value === "string" && /^https?:\/\/\S+$/i.test(value.trim());

// The team's timezone. "Today" is worked out here on the server AND in the
// browser, so both must agree (else Vercel's UTC clock and a phone in India
// disagree for 5½ hours a day, and React reports a hydration mismatch).
export const APP_TIME_ZONE = process.env.NEXT_PUBLIC_TIME_ZONE || "Asia/Kolkata";
const dayParts = new Intl.DateTimeFormat("en-US", { timeZone: APP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

// Today (or the given moment) as yyyy-mm-dd in APP_TIME_ZONE.
export function todayIso(date = new Date()) {
  const p = Object.fromEntries(dayParts.formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2026-12-05" -> "05 Dec" (or "05 Dec 26" with year). Plain string maths, no
// Intl, so server and browser always print exactly the same text.
export function formatDate(iso, { year = false } = {}) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  const month = MONTH_NAMES[Number(m) - 1];
  if (!month) return "";
  return `${d} ${month}${year ? ` ${y.slice(2)}` : ""}`;
}

// The KRA year runs April to March: 2026-12-25 -> "2026-27".
export function kraYearOf(iso) {
  const [y, m] = iso.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export function kraYearRange(year) {
  const start = Number(year.slice(0, 4));
  return { from: `${start}-04-01`, to: `${start + 1}-03-31` };
}

// Dropdown options for a form's Type field, limited to what this user's KRA
// points use (so a KRA without "Complex Feature" never shows it).
// A point with no types ("any type", e.g. "Develop and maintain applications")
// adds the form's first option (Task for work logs), so the Type dropdown is
// never empty.
export function allowedTypes(formKey, points) {
  const form = FORMS[formKey];
  if (!form?.typeField) return [];
  const field = form.fields.find((f) => f.key === form.typeField);
  const used = new Set();
  for (const point of points) {
    if (point.form_key !== formKey || point.rule === "accepted" || point.rule === "no_bugs") continue;
    if (!point.types?.length) used.add(field.options[0]);
    for (const type of point.types ?? []) used.add(type);
  }
  return field.options.filter((option) => used.has(option));
}

// Forms this user's KRA needs at all.
export function allowedForms(points) {
  const used = new Set(points.map((p) => p.form_key).filter(Boolean));
  return FORM_KEYS.filter((key) => used.has(key));
}

// Checks and cleans one submitted entry. Returns { ok, data, errors }.
export function validateEntry(formKey, input, types) {
  const form = FORMS[formKey];
  const data = {};
  const errors = {};
  for (const field of form.fields) {
    let value = input?.[field.key];
    if (value != null && typeof value === "object") {
      errors[field.key] = "Must be text";
      value = "";
    }
    value = typeof value === "string" ? value.replace(HIDDEN_CHARS, "").trim() : value == null ? "" : String(value);

    if (field.type === "date" && value && !isRealDate(value)) errors[field.key] = `Use a real date between ${MIN_YEAR} and ${MAX_YEAR}`;

    let options = field.options;
    if (field.key === form.typeField && types) options = types;
    if (field.type === "select" && value && !options.includes(value)) errors[field.key] = "Pick one of the options";

    const max = LIMITS[field.type];
    if (max && value.length > max) errors[field.key] = `Keep it under ${max} characters`;
    if (field.type === "link" && /^\s*(javascript|data|vbscript):/i.test(value)) errors[field.key] = "Not a valid link";

    if (field.required && !value && !errors[field.key]) errors[field.key] = `${field.label} is required`;
    if (value) data[field.key] = value;
  }

  const main = data[form.dateField];
  const mainLabel = form.fields.find((f) => f.key === form.dateField)?.label.toLowerCase();
  for (const key of AFTER_MAIN_DATE[formKey] ?? []) {
    if (data[key] && main && !errors[key] && data[key] < main) errors[key] = `Can't be before the ${mainLabel}`;
  }
  return { ok: Object.keys(errors).length === 0, data, errors };
}

// The columns kept outside the JSON for filtering and charts.
export function summaryColumns(formKey, data) {
  const form = FORMS[formKey];
  return {
    entry_date: data[form.dateField],
    project: data.project ?? "",
    entry_type: form.typeField ? data[form.typeField] ?? "" : "",
    status: entryStatus(formKey, data),
    has_proof: form.proofFields.some((key) => Boolean(data[key])),
  };
}

// Status shown in lists. GitHub has no status field: it is "Ongoing" until its end date.
export function entryStatus(formKey, data, today = todayIso()) {
  const form = FORMS[formKey];
  if (form.statusField) return data[form.statusField] ?? "";
  if (formKey === "github") return data.end_date && data.end_date < today ? "Done" : "Ongoing";
  if (formKey === "team") return data.outcome ? "Done" : "Logged";
  return "";
}

// The columns of one form's sheet, in Excel order: every field, plus the work
// log's auto columns after "Actual end date". Used by the Excel download and
// by the on-screen sheet, so both always look the same. width = Excel units.
export function sheetColumns(formKey) {
  const form = FORMS[formKey];
  const cols = form.fields.map((f) => ({
    key: f.key,
    label: f.label,
    type: f.type,
    field: f,
    width: f.type === "textarea" ? 42 : f.type === "date" ? 13 : f.type === "link" ? 34 : 18,
  }));
  if (formKey === "worklog") {
    const at = cols.findIndex((c) => c.key === "actual_end") + 1;
    cols.splice(at, 0,
      { key: "_planned", label: "Days planned (auto)", type: "auto", width: 11 },
      { key: "_taken", label: "Days taken (auto)", type: "auto", width: 11 },
      { key: "_ontime", label: "On time? (auto)", type: "auto", width: 14 });
  }
  return cols;
}

// Working days (Mon–Fri) from a to b inclusive, like Excel's NETWORKDAYS.
export function networkDays(a, b) {
  if (!a || !b) return null;
  let start = Date.parse(`${a}T00:00:00Z`);
  let end = Date.parse(`${b}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  const sign = end < start ? -1 : 1;
  if (sign < 0) [start, end] = [end, start];
  const days = Math.round((end - start) / 86400000) + 1;
  const startDay = new Date(start).getUTCDay();
  let count = Math.floor(days / 7) * 5;
  for (let i = 0; i < days % 7; i++) {
    const day = (startDay + i) % 7;
    if (day !== 0 && day !== 6) count++;
  }
  return count * sign;
}

// Work log timing, same as the Excel sheet's auto columns.
export function worklogTiming(data, today = todayIso()) {
  const planned = networkDays(data.start_date, data.expected_end);
  // An end date only counts once the task is Completed (a task moved back to
  // In Progress isn't "Late").
  const end = data.actual_end && (!data.status || data.status === "Completed") ? data.actual_end : "";
  const taken = end ? networkDays(data.start_date, end) : null;
  let onTime = "";
  if (end && data.expected_end) onTime = end <= data.expected_end ? "On time" : "Late";
  else if (end) onTime = "Done";
  else if (data.status === "Completed") onTime = "Add actual end date";
  else if (data.expected_end && data.expected_end < today) onTime = "Overdue";
  else if (data.expected_end) onTime = "In progress";
  return { planned, taken, onTime };
}

// Fields that describe one particular outcome, so a copy starts without them.
const NOT_COPIED = new Set(["root_cause", "end_approved_by", "outcome", "action", "verified_by"]);

// A new entry pre-filled from an old one ("Duplicate", for recurring work):
// keeps what the work is (project, type, description, people), resets dates,
// status and proof.
export function duplicateData(formKey, data, today = todayIso()) {
  const form = FORMS[formKey];
  const copy = {};
  for (const field of form.fields) {
    const value = data?.[field.key];
    if (field.type === "date") {
      if (field.defaultToday) copy[field.key] = today;
    } else if (field.type === "link" || NOT_COPIED.has(field.key)) {
      continue;
    } else if (field.type === "select" && field.key !== form.typeField && field.default) {
      copy[field.key] = field.default;
    } else if (value) {
      copy[field.key] = value;
    }
  }
  return copy;
}
