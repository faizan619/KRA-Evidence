// The KPI point library: every KPI point seen in the team's KRAs (Faizan,
// Ashwin, Karunakar, Sachin, Affan), each tied to the evidence that proves it.
// A person's KRA is a choice of these points (in their own sections, with
// their own wording, weights and targets) plus any custom points. Their forms,
// dropdown choices and Excel tabs follow from that choice.
//
// Plain module with no imports: used by the browser, the server and scripts.

// evidence: form = which form records it; types = which Type values count
// (null = any type that person can pick); rule = how it is judged (see coverage.js).
export const LIBRARY = [
  // Develop applications
  { key: "architecture", group: "Develop applications", label: "Design software & database architecture", text: "Design and implement scalable, maintainable, and efficient software and database architecture with adherence to best design principles, patterns, and industry standards.", form: "worklog", types: ["Architecture Design"], rule: "count", match: /architect/ },
  { key: "build", group: "Develop applications", label: "Develop & maintain applications/APIs with documents", text: "Develop and maintain software applications, APIs, and application modules with documents.", form: "worklog", types: null, rule: "count", match: /develop (and|&) maintain/ },
  { key: "impact", group: "Develop applications", label: "Impact analysis, task breakdown & timelines", text: "Conduct impact analysis and provide detailed task breakdown and timelines.", form: "worklog", types: null, rule: "planned", match: /impact analysis|task breakdown/ },
  { key: "complex", group: "Develop applications", label: "Lead complex features & modules", text: "Lead the development of complex features and modules.", form: "worklog", types: ["Complex Feature"], rule: "count", match: /complex feature|lead the development/ },
  { key: "on_time", group: "Develop applications", label: "Complete tasks within agreed timelines", text: "Completes tasks within agreed timelines.", form: "worklog", types: null, rule: "on_time", match: /complete.*timeline|within agreed/ },
  { key: "troubleshoot", group: "Develop applications", label: "Troubleshoot issues & deploy solutions", text: "Troubleshoot issues and deploy or propose solutions.", form: "worklog", types: ["Issue / Bug"], rule: "count", match: /troubleshoot/ },
  { key: "clean_code", group: "Develop applications", label: "Write clean, efficient code (code reviewed by others)", text: "Write clean and efficient code following coding standards.", form: "review", types: ["My code was reviewed"], rule: "count", match: /clean/ },

  // Code quality & security
  { key: "code_review", group: "Code quality & security", label: "Conduct code reviews", text: "Conduct code reviews and ensure adherence to coding standards.", form: "review", types: ["Reviewed others' code"], rule: "count", match: /code review/ },
  { key: "risks", group: "Code quality & security", label: "Early identification of risks & dependencies", text: "Early identification of risks & dependencies.", form: "risk", types: ["Early Risk Identification"], rule: "count", match: /risk/ },
  { key: "security", group: "Code quality & security", label: "Security best practices", text: "Implement security best practices to prevent vulnerabilities.", form: "risk", types: ["Security / Vulnerability Prevention"], rule: "count", match: /security|vulnerab/ },
  { key: "unit_testing", group: "Code quality & security", label: "Unit testing, fix bugs & performance issues", text: "Perform unit testing. Identify and fix software bugs and performance issues.", form: "risk", types: ["Unit Testing"], rule: "count", match: /unit test/ },
  { key: "no_prod_errors", group: "Code quality & security", label: "No post-production errors", text: "No post production errors.", form: "worklog", types: null, rule: "no_bugs", match: /post.?production|production error/ },
  { key: "github", group: "Code quality & security", label: "Use GitHub for version control", text: "Use of GitHub for version control.", form: "github", types: null, rule: "count", match: /git ?hub|gitub|version control/ },

  // Mentorship & collaboration
  { key: "mentor", group: "Mentorship & collaboration", label: "Mentor junior developers", text: "Mentor junior developers, guide them on best practices, and provide technical support, foster a culture of learning, knowledge sharing, and innovation within the team.", form: "team", types: ["Guide Junior"], rule: "count", match: /mentor/ },
  { key: "cross_team", group: "Mentorship & collaboration", label: "Collaborate with cross-functional teams", text: "Collaborate effectively with cross-functional teams.", form: "team", types: ["Cross-Functional"], rule: "count", match: /cross.?functional/ },
  { key: "feedback", group: "Mentorship & collaboration", label: "Constructive feedback to juniors", text: "Provide constructive feedback to junior developers for code improvement.", form: "team", types: ["Constructive Feedback"], rule: "count", match: /feedback/ },

  // Continuous learning
  { key: "prof_dev", group: "Continuous learning", label: "Professional development", text: "Engaging in professional development to enhance skills and performance.", form: "selfdev", types: ["Learning"], rule: "count", match: /professional development|enhance skills/ },
  { key: "knowledge", group: "Continuous learning", label: "Knowledge-sharing sessions & discussions", text: "Conduct & contribute to knowledge-sharing sessions and technical discussions.", form: "team", types: ["Knowledge Sharing"], rule: "count", match: /knowledge.?sharing|technical discussion/ },
  { key: "ideas", group: "Continuous learning", label: "Suggestions for improvements or automation", text: "Suggestions for improvements or automation.", form: "selfdev", types: ["Improvement", "Automation"], rule: "count", target: 1, match: /suggestion|automation/ },

  // Process discipline (no evidence to log)
  { key: "escalation", group: "Process discipline", label: "Zero escalation emails", text: "Zero escalation emails.", form: null, types: null, rule: "accepted", match: /zero escalation|escalation e-?mail/ },
  { key: "timings", group: "Process discipline", label: "Office timings & attendance", text: "Consistently adheres to office timings and attendance requirements.", form: null, types: null, rule: "accepted", match: /office timing|attendance/ },
  { key: "sop", group: "Process discipline", label: "Follow SOPs & processes", text: "Follows SOPs and processes (workmate, leave, escalation policy).", form: null, types: null, rule: "accepted", match: /\bsop|process(es)? \(|workmate/ },
];

export const LIBRARY_BY_KEY = Object.fromEntries(LIBRARY.map((p) => [p.key, p]));
export const isLibraryKey = (key) => typeof key === "string" && Object.hasOwn(LIBRARY_BY_KEY, key);

// Size limits for one KRA, checked by the server and shown in the builder.
export const KRA_LIMITS = { sections: 12, points: 80, pointsPerSection: 30, text: 500, sectionName: 150, name: 120, description: 255 };

// The point's evidence settings as stored in the database.
export function evidenceOf(libKey) {
  if (!isLibraryKey(libKey)) return null;
  const p = LIBRARY_BY_KEY[libKey];
  return { lib_key: p.key, form_key: p.form, types: p.types, rule: p.rule };
}

// Library point for a piece of KRA text, or null. The order of LIBRARY
// matters: e.g. "mentor … knowledge sharing" is mentoring, not knowledge sharing.
export function matchPoint(text) {
  const t = String(text).toLowerCase().replace(/\s+/g, " ");
  return LIBRARY.find((p) => p.match.test(t)) ?? null;
}

// "(2 annually)" -> 2 ("(0 annually)" -> null)
export function targetFromText(text) {
  const m = /\((\d{1,3})\s*(annually|per year|a year|yearly|in a year)\)/i.exec(text);
  return m ? Number(m[1]) || null : null;
}

// "1. ", "a) ", "• ", "- ", "* " at the start of a line: a new point.
const MARKER = /^\s*(?:(?:\d{1,2}|[A-Za-z])[.)]\s+|[•▪●◦·]\s*|[-–*]\s+)/;
// In column A (the KRA name) only digits or bullets count, so "A. Develop" stays a name.
const NAME_MARKER = /^\s*(?:\d{1,2}[.)]\s+|[•▪●◦·]\s*|[-–*]\s+)/;
const WEIGHT = /^(\d{1,3}(?:\.\d+)?|\.\d+)\s*(%?)$/;
const unquote = (t) => t.replace(/^"+|"+$/g, "").trim();

// Splits Excel's tab-separated copy into rows of cells. A cell in quotes may
// hold several lines ("" is a quote inside it). Returns null when a quote is
// never closed, so the caller can read the text line by line instead.
function splitTsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === "\t") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (quoted) return null;
  row.push(cell);
  rows.push(row);
  return rows;
}

// Reads a KRA table copied from Excel (columns: KRA | KPI points | Weightage,
// cells with several lines) and returns sections with matched points.
// Works with Excel's tab-separated copy (with or without the quotes Excel puts
// around multi-line cells), "40%" or 0.4 weights, an S.No column, numbered,
// bulleted or plain points, and one point per row under a merged KRA cell.
export function parseKraText(raw) {
  const text = String(raw).replace(/\r\n?/g, "\n");
  const rows = splitTsv(text) ?? text.split("\n").map((line) => line.split("\t"));
  const sections = [];
  let current = null;

  // newRow: the text starts a new Excel row, so its first line is a new point.
  const addCell = (cellText, newRow) => {
    if (!current) return;
    const lines = String(cellText).split("\n").map(unquote).filter(Boolean);
    lines.forEach((line, n) => {
      if (MARKER.test(line)) {
        const clean = line.replace(MARKER, "").trim();
        if (clean) current.lines.push(clean);
      } else if ((newRow && n === 0) || current.lines.length === 0) current.lines.push(line);
      else current.lines[current.lines.length - 1] += ` ${line}`; // wrapped line
    });
  };

  // An S.No column: column A is a bare number on rows that have 3+ cells.
  const dataRows = rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
  const wide = dataRows.filter((r) => r.length >= 3 && !/^(s\.?\s*no\.?|sr\.?\s*no\.?|#|kras?)$/i.test(r[0]));
  const serialColumn = wide.length > 0 && wide.every((r) => r[0] === "" || /^\d{1,3}\.?$/.test(r[0]));

  for (const row of dataRows) {
    let cells = serialColumn && row.length >= 2 ? row.slice(1) : [...row];
    const nonEmpty = cells.filter(Boolean);
    // header row
    if (nonEmpty.some((c) => /^kras?$/i.test(c)) || (/\bkra\b/i.test(cells[0]) && nonEmpty.some((c) => /weight/i.test(c)))) continue;
    if (/^(s\.?\s*no\.?|sr\.?\s*no\.?)$/i.test(row[0])) continue;

    // weight = first plain number after the text (later numbers, like a TL's
    // rating column, are ignored)
    let weight = null;
    const at = cells.findIndex((c, i) => i >= 1 && WEIGHT.test(c));
    if (at > 0) {
      const [, num, pct] = WEIGHT.exec(cells[at]);
      weight = { value: Number(num), pct: Boolean(pct) };
      cells = cells.slice(0, at);
    }

    const rest = cells.slice(1).filter(Boolean).join("\n");
    if (cells.length > 1 && cells[0] && !(rest ? NAME_MARKER : MARKER).test(unquote(cells[0]))) {
      // a new KRA row: name in column A, first point in column B
      current = { name: unquote(cells[0].replace(/\s*\n\s*/g, " ")), weight: null, lines: [] };
      sections.push(current);
      addCell(rest, true);
    } else if (cells.length > 1 && !cells[0]) {
      addCell(rest, true); // another row under a merged KRA cell
    } else {
      addCell(cells.join("\n"), false); // a line of a multi-line cell pasted without quotes
    }
    if (weight !== null && current) current.weight = weight;
  }

  // 0.4 / 0.3 / … (Excel % cells copied as fractions) -> 40 / 30 / …
  const weights = sections.map((s) => s.weight).filter(Boolean);
  const fractions = weights.length > 0 && weights.every((w) => !w.pct && w.value <= 1) && weights.some((w) => w.value > 0);
  const weightOf = (w) => (w ? Math.min(100, Math.max(0, Math.round(fractions ? w.value * 100 : w.value))) : 0);

  return sections
    .filter((s) => s.name)
    .map((s) => ({
      name: s.name,
      weight: weightOf(s.weight),
      points: s.lines.map((text) => {
        const lib = matchPoint(text);
        const target = targetFromText(text);
        return lib
          ? { text, ...evidenceOf(lib.key), target: lib.rule === "count" && lib.key === "ideas" ? target ?? 1 : target }
          : { text, lib_key: null, form_key: null, types: null, rule: "count", target };
      }),
    }));
}

// Ready-made KRAs to start from (also the first-time seeds).
// [section name, weight, [[libKey, own text?, target?], …]]
const own = (key, text, target) => [key, text, target];
export const PRESETS = [
  {
    name: "Software Developer (Faizan)",
    description: "6 develop points incl. architecture and complex features; mentorship with feedback; 2 ideas a year.",
    sections: [
      ["Develop Applications (Coding & Designing architecture)", 30, ["architecture", "build", "impact", "complex", "on_time", "troubleshoot"]],
      ["Code Quality & Security", 30, ["code_review", "risks", "security", "unit_testing", "no_prod_errors", "github"]],
      ["Mentorship & Team Collaboration", 20, ["mentor", "cross_team", "feedback"]],
      ["Continuous Learning and Improvement", 10, ["prof_dev", "knowledge", own("ideas", "Suggestions for improvements or automation (2 annually).", 2)]],
      ["Process Discipline and Punctuality", 10, ["timings", "sop", "escalation"]],
    ],
  },
  {
    name: "Developer (Ashwin, Karunakar, Sachin)",
    description: "4 develop points; full code quality & security; mentorship; 1 idea a year.",
    sections: [
      ["Develop Applications (Coding)", 32, ["build", "impact", "on_time", "troubleshoot"]],
      ["Code Quality & Security", 30, ["code_review", "risks", "security", "unit_testing", "no_prod_errors", "github"]],
      ["Mentorship & Team Collaboration", 18, ["mentor", "cross_team"]],
      ["Continuous Learning and Improvement", 10, ["prof_dev", "knowledge", own("ideas", "Suggestions for improvements or automation (1 annually).", 1)]],
      ["Process Discipline and Punctuality", 10, ["timings", "sop", "escalation"]],
    ],
  },
  {
    name: "Developer (Affan)",
    description: "Clean code and testing focus; no mentorship or ideas target.",
    sections: [
      ["Develop Applications (Coding)", 40, ["build", own("clean_code", "Write clean and efficient code following coding standards."), "on_time", own("troubleshoot", "Troubleshoot issues and deploy solutions.")]],
      ["Code Quality, Testing & Debugging", 35, [own("clean_code", "Write clean, maintainable, efficient and error free code."), "security", "unit_testing", "no_prod_errors", "github"]],
      ["Continuous Learning and Improvement", 10, ["prof_dev", own("knowledge", "Contribute knowledge-sharing sessions and technical discussions.")]],
      ["Process Discipline and Punctuality", 15, ["timings", "sop", "escalation"]],
    ],
  },
];

// A preset expanded into { name, description, sections: [{ name, weight, points }] }.
export function expandPreset(preset) {
  return {
    name: preset.name,
    description: preset.description,
    sections: preset.sections.map(([name, weight, keys]) => ({
      name,
      weight,
      points: keys.map((entry) => {
        const [key, text, target] = Array.isArray(entry) ? entry : [entry];
        const lib = LIBRARY_BY_KEY[key];
        return { text: text ?? lib.text, ...evidenceOf(key), target: target ?? null };
      }),
    })),
  };
}
