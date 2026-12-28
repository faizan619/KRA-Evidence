import "server-only";
import { json, query } from "@/server/db";
import { FORMS } from "@/lib/forms";

let warned = false;
const missingTable = (error) => error?.code === "ER_NO_SUCH_TABLE" || (/entry_history/.test(error?.message ?? "") && /exist/i.test(error?.message ?? ""));

// Fields that differ between two versions of an entry: { key: [old, new] }.
export function diffEntry(kind, before = {}, after = {}) {
  const keys = [...new Set([...(FORMS[kind]?.fields.map((f) => f.key) ?? []), ...Object.keys(before), ...Object.keys(after)])];
  const changes = {};
  for (const key of keys) {
    const a = before[key] ?? "";
    const b = after[key] ?? "";
    if (a !== b) changes[key] = [a, b];
  }
  return changes;
}

// Writes one history row. Never throws: the entry itself is already saved,
// and a history problem must not show the user an error for a good save.
export async function recordHistory({ entryId, userId, actorId = userId, kind, action, changes = null }) {
  try {
    await query(
      "INSERT INTO entry_history (entry_id, user_id, actor_id, kind, action, changes) VALUES (?, ?, ?, ?, ?, ?)",
      [entryId, userId, actorId, kind, action, changes ? JSON.stringify(changes) : null]
    );
  } catch (error) {
    if (missingTable(error)) {
      if (!warned) console.warn("entry_history table is missing: run `npm run db:setup` to turn on edit history.");
      warned = true;
    } else {
      console.error("Could not record history:", error?.message);
    }
  }
}

export const HISTORY_SHOWN = 50;

// History of one entry, newest first: the latest 50 rows, plus totals so the
// page can say "Showing 50 of N" and still show when the entry was created.
// { ready (table exists), rows, total, edits, createdAt (null = no create row) }
export async function entryHistory(userId, entryId) {
  try {
    const [rows, counts] = await Promise.all([
      query(
        `SELECT h.id, h.action, h.changes, h.created_at, h.actor_id, u.name AS actor
           FROM entry_history h LEFT JOIN users u ON u.id = h.actor_id
          WHERE h.entry_id = ? AND h.user_id = ?
          ORDER BY h.id DESC LIMIT ${HISTORY_SHOWN}`,
        [entryId, userId]
      ),
      query(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN action = 'update' THEN 1 ELSE 0 END) AS edits,
                MIN(CASE WHEN action = 'create' THEN created_at END) AS created_at
           FROM entry_history WHERE entry_id = ? AND user_id = ?`,
        [entryId, userId]
      ),
    ]);
    const c = counts[0] ?? {};
    return {
      ready: true,
      rows: rows.map((r) => ({ ...r, id: Number(r.id), changes: json(r.changes) })),
      total: Number(c.total ?? rows.length),
      edits: Number(c.edits ?? 0),
      createdAt: c.created_at ?? null,
    };
  } catch (error) {
    if (missingTable(error)) return { ready: false, rows: [], total: 0, edits: 0, createdAt: null };
    throw error;
  }
}
