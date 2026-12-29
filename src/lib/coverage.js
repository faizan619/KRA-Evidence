// How well each KPI point is covered by the user's entries. Pure functions,
// used by the dashboard, the admin overview and the Excel export.
import { FORMS, todayIso, worklogTiming } from "@/lib/forms";
import { missesProof } from "@/lib/gaps";

export const RULES = {
  count: "Count entries",
  planned: "Entries with a planned end date",
  on_time: "Finished on time",
  no_bugs: "No bugs in production",
  accepted: "No evidence needed",
};

// One plain sentence on how a point is proved.
export function evidenceText(p) {
  if (p.rule === "accepted") return "Nothing to log";
  const form = FORMS[p.form_key]?.label;
  if (!form) return "Choose how you'll prove it";
  if (p.rule === "no_bugs") return "Automatic: OK while no work log has a bug in production";
  if (p.rule === "on_time") return "Automatic: work logs finished by their expected end date";
  if (p.rule === "planned") return `${form} with an expected end date`;
  return p.types?.length ? `${form} · ${p.types.join(" / ")}` : form;
}

// Entries that count for a point: same form, and one of its types (if the form has types).
export function matchingEntries(point, entries) {
  if (!point.form_key) return [];
  const form = FORMS[point.form_key];
  const types = point.types ?? [];
  return entries.filter(
    (e) => e.kind === point.form_key && (!form?.typeField || types.length === 0 || types.includes(e.entry_type))
  );
}

// tone: "ok" | "warn" | "bad" | "muted"
export function pointStatus(point, entries, today = todayIso()) {
  const matched = matchingEntries(point, entries);
  // Same proof rule as the TL check: only entries that need proof now count against.
  const withProof = matched.filter((e) => !missesProof(e.kind, e.data ?? {})).length;
  const target = point.target ?? 1;
  const base = { count: matched.length, withProof, target: point.target ?? null };

  switch (point.rule) {
    case "accepted":
      return { ...base, label: "No evidence needed", tone: "muted" };

    case "no_bugs": {
      if (!entries.some((e) => e.kind === "worklog")) return { ...base, count: 0, label: "Nothing logged yet", tone: "muted" };
      const bugs = entries.filter((e) => e.kind === "worklog" && e.data?.bug_in_prod === "Yes").length;
      return bugs === 0
        ? { ...base, count: bugs, label: "No bugs", tone: "ok" }
        : { ...base, count: bugs, label: `${bugs} bug${bugs > 1 ? "s" : ""} in production`, tone: "bad" };
    }

    case "on_time": {
      const finished = matched.filter((e) => e.data?.actual_end && e.data?.expected_end);
      const late = finished.filter((e) => worklogTiming(e.data, today).onTime === "Late").length;
      const overdue = matched.filter((e) => worklogTiming(e.data, today).onTime === "Overdue").length;
      const base2 = { ...base, count: finished.length, withProof: finished.length - late };
      if (finished.length === 0 && overdue === 0) return { ...base2, label: "Nothing finished yet", tone: "muted" };
      if (late === 0 && overdue === 0) return { ...base2, label: `${finished.length} of ${finished.length} on time`, tone: "ok" };
      const parts = [];
      if (late) parts.push(`${late} late`);
      if (overdue) parts.push(`${overdue} overdue`);
      return { ...base2, label: parts.join(", "), tone: overdue ? "bad" : "warn" };
    }

    case "planned": {
      const planned = matched.filter((e) => e.data?.expected_end).length;
      if (matched.length === 0) return { ...base, label: "No entries", tone: "bad" };
      if (planned < matched.length) return { ...base, label: `Add expected end date to ${matched.length - planned}`, tone: "warn" };
      return { ...base, label: "OK", tone: "ok" };
    }

    default: {
      // Target 0 means "nothing required": no entries is fine.
      if (point.target === 0 && matched.length === 0) return { ...base, label: "OK", tone: "ok" };
      if (matched.length === 0) return { ...base, label: point.target ? `Need ${target}` : "No entries", tone: "bad" };
      if (matched.length < target) return { ...base, label: `Need ${target - matched.length} more`, tone: "warn" };
      if (withProof < matched.length) return { ...base, label: `Add proof or documentation to ${matched.length - withProof}`, tone: "warn" };
      return { ...base, label: "OK", tone: "ok" };
    }
  }
}

// Sections with their points and status, plus totals for the summary.
export function coverage(kra, entries, today = todayIso()) {
  let done = 0;
  let total = 0;
  const sections = kra.sections.map((section) => {
    const points = section.points.map((point) => {
      const status = pointStatus(point, entries, today);
      if (point.rule !== "accepted") {
        total++;
        if (status.tone === "ok") done++;
      }
      return { ...point, status };
    });
    return { ...section, points };
  });
  return { sections, done, total };
}
