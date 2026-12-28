// Pill colour for a status / timing word. Plain module: used by server pages and client components.
export function toneFor(status) {
  if (["On time", "Completed", "Fixed", "Done", "Approved", "Implemented", "Issue Not Found", "Not Required"].includes(status)) return "tone-ok";
  if (["Late", "Overdue", "Delayed", "Rejected", "Open", "High"].includes(status)) return status === "Open" ? "tone-warn" : "tone-bad";
  if (["Add actual end date", "On Hold", "Medium", "Suggested"].includes(status)) return "tone-warn";
  if (["In Progress", "In progress", "Ongoing"].includes(status)) return "tone-info";
  return "tone-muted";
}
