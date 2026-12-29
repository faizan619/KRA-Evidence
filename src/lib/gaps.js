// "TL check": what an entry still needs before a TL can validate it, e.g. a
// finished feature without its documentation link. Pure functions used by the
// dashboard, the sheets and the entry form. They don't depend on today's date,
// so the server and the browser always agree.
//
// To change what your team requires, edit RULES below. Each rule:
//   key   the field that should be filled
//   when  (data) => true if this entry needs it (default: always)
//   why   one short line shown to the user
import { FORMS } from "./forms.js";

const done = (s) => s === "Completed";
const has = (data, ...keys) => keys.some((k) => Boolean(data[k]));
const needsDoc = (d) => d.type === "Complex Feature" || d.type === "Architecture Design";

const RULES = {
  worklog: [
    // Features and designs need their documentation; other finished work needs any proof.
    { key: "proof_url", label: "Proof", when: (d) => done(d.status) && !needsDoc(d) && !has(d, "proof_url", "doc_url"), why: "A link or mail your TL can check" },
    { key: "doc_url", label: "Documentation", when: (d) => done(d.status) && needsDoc(d), why: "Features and designs need their documentation link" },
    { key: "actual_end", when: (d) => done(d.status), why: "Needed to check it was on time" },
    { key: "expected_end", when: (d) => d.status && d.status !== "Not Started", why: "Needed to check it was on time" },
    { key: "root_cause", label: "Root cause & fix", when: (d) => (d.type === "Issue / Bug" && done(d.status)) || d.bug_in_prod === "Yes", why: "TL checks how the issue was fixed" },
    { key: "end_approved_by", label: "Who approved the late finish", when: (d) => done(d.status) && d.actual_end && d.expected_end && d.actual_end > d.expected_end, why: "Finished late: who approved the new date?" },
  ],
  team: [
    { key: "given_to", why: "Who you guided or helped" },
    { key: "proof_url", label: "Proof", why: "Mail, PPT or chat your TL can check" },
  ],
  github: [
    { key: "repo_url", why: "So your TL can open the repository" },
  ],
  risk: [
    { key: "action", when: (d) => d.result === "Fixed", why: "What you did to fix it" },
    { key: "proof_url", label: "Proof", why: "Mail, ticket or report your TL can check" },
  ],
  review: [
    { key: "fix_date", when: (d) => d.fix_status === "Fixed", why: "When the comment was fixed" },
    { key: "proof_url", label: "Proof", why: "Link to the review or PR" },
  ],
  selfdev: [
    { key: "completed_on", when: (d) => d.status === "Completed" || d.status === "Implemented", why: "When you finished it" },
    { key: "told_tl_on", when: (d) => d.type === "Improvement" || d.type === "Automation", why: "Ideas count once your TL has heard them" },
    { key: "proof_url", label: "Proof", when: (d) => ["Completed", "Implemented", "Approved"].includes(d.status), why: "Certificate, notes or mail" },
  ],
};

// [{ key, label, why }] for one entry; empty when nothing is missing.
export function entryGaps(kind, data = {}) {
  const form = FORMS[kind];
  if (!form) return [];
  return (RULES[kind] ?? [])
    .filter((r) => !data[r.key] && (!r.when || r.when(data)))
    .map((r) => ({ key: r.key, label: r.label ?? form.fields.find((f) => f.key === r.key)?.label ?? r.key, why: r.why }));
}

// Fields the TL may ask for on this form (some only in certain cases, e.g.
// Root cause only for issues). Used to mark those columns in the template.
export function tlFields(kind) {
  return [...new Set((RULES[kind] ?? []).map((r) => r.key))];
}

// True when the entry is missing its proof (any of the form's proof fields).
// The one proof rule used by the TL card, the KPI coverage and the stats.
export function missesProof(kind, data = {}) {
  const proof = FORMS[kind]?.proofFields ?? [];
  return entryGaps(kind, data).some((g) => proof.includes(g.key));
}

// Entries that need something, oldest first (the longer it waits, the harder
// it is to find the proof). entries: [{ id, kind, data }]
export function entriesWithGaps(entries) {
  return entries
    .map((e) => ({ ...e, gaps: entryGaps(e.kind, e.data) }))
    .filter((e) => e.gaps.length)
    .sort((a, b) => {
      const da = String(a.data[FORMS[a.kind].dateField] ?? "");
      const db = String(b.data[FORMS[b.kind].dateField] ?? "");
      return da < db ? -1 : da > db ? 1 : a.id - b.id;
    });
}

// Short title of an entry for lists.
export const entryTitle = (kind, data) => String(data?.[FORMS[kind]?.titleField] ?? "").split("\n")[0] || FORMS[kind]?.singular || "Entry";
