import "server-only";
import { json, query, queryOne, transaction } from "@/server/db";
import { FORMS, kraYearOf, summaryColumns, validateEntry, allowedTypes, todayIso } from "@/lib/forms";
import { diffEntry, recordHistory } from "@/server/history";
import { fingerprint } from "@/lib/excelImport";

function parse(row) {
  return { ...row, id: Number(row.id), data: json(row.data) ?? {} };
}

// Entries of one user for a KRA year, newest first. Optional filters:
// kind, project, from/to (yyyy-mm-dd, on the entry's main date).
// limit: max rows (newest first); null = all rows (export, summary).
export async function listEntries(userId, year, { kind, project, from, to, limit = 2000 } = {}) {
  const where = ["user_id = ?", "kra_year = ?"];
  const params = [userId, year];
  if (kind) { where.push("kind = ?"); params.push(kind); }
  if (project) { where.push("project = ?"); params.push(project); }
  if (from) { where.push("entry_date >= ?"); params.push(from); }
  if (to) { where.push("entry_date <= ?"); params.push(to); }
  const rows = await query(
    `SELECT id, kind, entry_date, project, entry_type, status, has_proof, data, updated_at
       FROM entries WHERE ${where.join(" AND ")}
      ORDER BY entry_date DESC, id DESC${limit ? ` LIMIT ${Number(limit)}` : ""}`,
    params
  );
  return rows.map(parse);
}

export async function countByKind(userId, year) {
  const rows = await query("SELECT kind, COUNT(*) AS n FROM entries WHERE user_id = ? AND kra_year = ? GROUP BY kind", [userId, year]);
  return Object.fromEntries(rows.map((r) => [r.kind, Number(r.n)]));
}

export async function getEntry(userId, id) {
  const row = await queryOne("SELECT id, kind, entry_date, project, entry_type, status, has_proof, data FROM entries WHERE id = ? AND user_id = ?", [id, userId]);
  return row ? parse(row) : null;
}

// Projects this user has typed before (for the Project suggestions).
export async function projectsOf(userId) {
  const rows = await query("SELECT project, MAX(entry_date) AS last FROM entries WHERE user_id = ? AND project <> '' GROUP BY project ORDER BY last DESC LIMIT 50", [userId]);
  return rows.map((r) => r.project);
}

const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
const SAVE_FAILED = { ok: false, status: 500, errors: { _: "Couldn't save right now. Please try again." } };

// Fills what the server always decides itself (so a raw API call can't skip it).
function serverRules(formKey, data, today) {
  if (formKey === "worklog" && data.status === "Completed" && !data.actual_end) data.actual_end = today;
  return data;
}

// Validates against the form and the user's KRA, then saves, and records the
// change in the edit history. Each save runs in a transaction that locks the
// row (or, for a new entry, the user), so two quick saves can't overwrite
// each other.
//   partial: merge `input` into the stored data (the sheet's single-cell edits)
//   base:    the data the browser started from; if the stored data changed
//            since, nothing is saved and { conflict: true, current } is returned
// Returns { ok, id, unchanged?, duplicate? } or { ok:false, status, errors, conflict?, current? }.
export async function saveEntry(userId, kra, formKey, input, entryId = null, { partial = false, base = null } = {}) {
  const form = FORMS[formKey];
  if (!form || !input || typeof input !== "object" || Array.isArray(input)) return { ok: false, status: 400, errors: { _: "Nothing to save." } };
  const today = todayIso();
  let outcome;
  try {
    outcome = await transaction(async (q) => {
      let current = null;
      if (entryId) {
        const [row] = await q("SELECT id, kind, data FROM entries WHERE id = ? AND user_id = ? FOR UPDATE", [entryId, userId]);
        if (!row || row.kind !== formKey) return { ok: false, status: 404, errors: { _: "Entry not found." } };
        current = json(row.data) ?? {};
        // A changed entry is a conflict, unless it already holds exactly what is
        // being sent (a re-sent save whose first reply was lost).
        const incoming = partial ? { ...current, ...input } : input;
        if (base && typeof base === "object" && fingerprint(formKey, base) !== fingerprint(formKey, current) && fingerprint(formKey, incoming) !== fingerprint(formKey, current)) {
          return { ok: false, status: 409, conflict: true, current, errors: { _: "This entry was changed somewhere else since you opened it." } };
        }
      } else {
        await q("SELECT id FROM users WHERE id = ? FOR UPDATE", [userId]);
      }

      const types = form.typeField ? allowedTypes(formKey, kra.points) : null;
      // Editing an old entry keeps its type even if the KRA no longer lists it.
      const oldType = current?.[form.typeField];
      if (types && oldType && !types.includes(oldType)) types.push(oldType);

      const merged = partial && current ? { ...current, ...input } : input;
      const result = validateEntry(formKey, merged, types);
      if (!result.ok) return { ok: false, status: 422, errors: result.errors };
      const data = serverRules(formKey, result.data, today);

      const cols = summaryColumns(formKey, data);
      const values = [kraYearOf(cols.entry_date), cols.entry_date, cols.project.slice(0, 120), cols.entry_type.slice(0, 60), cols.status.slice(0, 40), cols.has_proof, JSON.stringify(data)];

      if (entryId) {
        const changes = diffEntry(formKey, current, data);
        if (Object.keys(changes).length === 0) return { ok: true, id: entryId, unchanged: true, data };
        await q(
          "UPDATE entries SET kra_year = ?, entry_date = ?, project = ?, entry_type = ?, status = ?, has_proof = ?, data = ? WHERE id = ? AND user_id = ?",
          [...values, entryId, userId]
        );
        return { ok: true, id: entryId, data, history: { action: "update", changes } };
      }

      // Locking reads (FOR UPDATE) see the latest committed rows; plain reads in
      // a transaction see a snapshot from its start and would miss a save that
      // finished while we waited for the lock.
      // The same entry sent again (offline queue in two tabs, a lost reply,
      // a double tap) within a few minutes returns the one already saved.
      const key = fingerprint(formKey, data);
      const recent = await q(
        "SELECT id, data FROM entries WHERE user_id = ? AND kind = ? AND created_at > ? ORDER BY id DESC LIMIT 50 FOR UPDATE",
        [userId, formKey, new Date(Date.now() - DUPLICATE_WINDOW_MS)]
      );
      const same = recent.find((r) => fingerprint(formKey, json(r.data) ?? {}) === key);
      if (same) return { ok: true, id: Number(same.id), duplicate: true, data };

      const r = await q(
        "INSERT INTO entries (kra_year, entry_date, project, entry_type, status, has_proof, data, user_id, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [...values, userId, formKey]
      );
      return { ok: true, id: Number(r.insertId), data, history: { action: "create", changes: data } };
    });
  } catch (error) {
    console.error("saveEntry failed:", error?.message);
    return SAVE_FAILED;
  }
  if (outcome.history) {
    await recordHistory({ entryId: outcome.id, userId, kind: formKey, ...outcome.history });
    delete outcome.history;
  }
  return outcome;
}

// Saves many already-validated rows at once (Excel import), all or nothing.
// The user row is locked, so two imports of the same file can't both insert;
// rows already in the app (same data) are skipped inside the lock.
// rows: [{ kind, data }]  ->  { imported, skipped }
export async function importEntries(userId, rows) {
  const stamp = (kind, data) => {
    const c = summaryColumns(kind, data);
    return [userId, kind, kraYearOf(c.entry_date), c.entry_date, c.project.slice(0, 120), c.entry_type.slice(0, 60), c.status.slice(0, 40), c.has_proof, JSON.stringify(data)];
  };
  const result = await transaction(async (q) => {
    await q("SELECT id FROM users WHERE id = ? FOR UPDATE", [userId]);
    const existing = await q("SELECT id, kind, data FROM entries WHERE user_id = ? FOR UPDATE", [userId]);
    const oldIds = new Set(existing.map((r) => Number(r.id)));
    const seen = new Set(existing.map((r) => fingerprint(r.kind, json(r.data) ?? {})));
    const fresh = [];
    for (const row of rows) {
      const key = fingerprint(row.kind, row.data);
      if (seen.has(key)) continue;
      seen.add(key);
      fresh.push({ ...row, key });
    }
    if (!fresh.length) return { imported: [], skipped: rows.length };

    for (let i = 0; i < fresh.length; i += 200) {
      const chunk = fresh.slice(i, i + 200);
      await q(
        "INSERT INTO entries (user_id, kind, kra_year, entry_date, project, entry_type, status, has_proof, data) VALUES ?",
        [chunk.map((r) => stamp(r.kind, r.data))]
      );
    }
    // Find the new ids: rows of this user that weren't there before (we hold the
    // user lock, so nothing else added any). Ids aren't always increasing on TiDB.
    const added = (await q("SELECT id, kind, data FROM entries WHERE user_id = ? FOR UPDATE", [userId])).filter((r) => !oldIds.has(Number(r.id)));
    const idByKey = new Map(added.map((r) => [fingerprint(r.kind, json(r.data) ?? {}), Number(r.id)]));
    const imported = fresh.map((r) => ({ ...r, id: idByKey.get(r.key) })).filter((r) => r.id);
    return { imported, skipped: rows.length - fresh.length };
  });
  // History: one "create" row per imported entry, in a few statements.
  for (let i = 0; i < result.imported.length; i += 200) {
    const chunk = result.imported.slice(i, i + 200);
    try {
      await query(
        "INSERT INTO entry_history (entry_id, user_id, actor_id, kind, action, changes) VALUES ?",
        [chunk.map((r) => [r.id, userId, userId, r.kind, "create", JSON.stringify(r.data)])]
      );
    } catch (error) {
      console.error("Could not record import history:", error?.message);
    }
  }
  return { imported: result.imported.length, skipped: result.skipped };
}

export async function deleteEntry(userId, id) {
  const existing = await getEntry(userId, id);
  if (!existing) return false;
  const r = await query("DELETE FROM entries WHERE id = ? AND user_id = ?", [id, userId]);
  if (r.affectedRows) await recordHistory({ entryId: id, userId, kind: existing.kind, action: "delete", changes: existing.data });
  return r.affectedRows > 0;
}

// Every entry of a user as "kind|canonical JSON", to spot rows already imported.
export async function entryFingerprints(userId) {
  const rows = await query("SELECT kind, data FROM entries WHERE user_id = ?", [userId]);
  return new Set(rows.map((r) => fingerprint(r.kind, json(r.data) ?? {})));
}
