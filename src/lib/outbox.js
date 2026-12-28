// Entries saved while offline wait here (in this browser's localStorage) and
// are sent when the network is back. Browser-only module.
//
// Everything is kept per account: the key carries the user id and every item
// stores it too, so on a shared phone User A's waiting entries are never sent
// into User B's account. Items in the old shared "kra-outbox" key (from before
// this change) can't be tied to an account, so they are never sent: the
// Waiting list shows them for the user to copy into a new entry or discard.
export const OUTBOX_EVENT = "kra-outbox-change";
export const LEGACY_KEY = "kra-outbox";
const SEND_TIMEOUT_MS = 20_000;

export const outboxKey = (userId) => `kra-outbox-${userId}`;
export const draftKey = (userId, kind) => `kra-draft-${userId}-${kind}`;
export const fixKey = (userId, entryId) => `kra-fix-${userId}-${entryId}`;

function parse(raw) {
  try {
    const items = JSON.parse(raw || "[]");
    return Array.isArray(items) ? items.filter((i) => i && typeof i === "object" && i.id && i.kind) : [];
  } catch {
    return [];
  }
}

// Raw stored text (cheap snapshot for useSyncExternalStore).
export function rawOutbox(userId) {
  if (userId == null) return "[]";
  return localStorage.getItem(outboxKey(userId)) || "[]";
}

// This user's waiting items.
export function readOutbox(userId) {
  if (userId == null) return [];
  return parse(rawOutbox(userId)).filter((item) => String(item.userId) === String(userId));
}

// Items from the old shared outbox: shown, never sent automatically.
export function readLegacyOutbox() {
  return parse(localStorage.getItem(LEGACY_KEY));
}

export function removeLegacy(id) {
  const rest = readLegacyOutbox().filter((item) => item.id !== id);
  if (rest.length) localStorage.setItem(LEGACY_KEY, JSON.stringify(rest));
  else localStorage.removeItem(LEGACY_KEY);
  window.dispatchEvent(new Event(OUTBOX_EVENT));
}

// One-time clean-up of old shared drafts ("kra-draft-<kind>"): they can't be
// tied to an account, so they're dropped instead of shown to whoever is here.
export function dropLegacyDrafts(kinds) {
  try {
    for (const kind of kinds) localStorage.removeItem(`kra-draft-${kind}`);
  } catch {}
}

function write(userId, items) {
  if (items.length) localStorage.setItem(outboxKey(userId), JSON.stringify(items));
  else localStorage.removeItem(outboxKey(userId));
  window.dispatchEvent(new Event(OUTBOX_EVENT));
}

function update(userId, id, patch) {
  write(userId, readOutbox(userId).map((x) => (x.id === id ? { ...x, ...patch } : x)));
}

// base = the entry data an edit form was opened with (edits only), so a later
// replay can't silently overwrite changes made meanwhile somewhere else.
export function queueEntry(userId, { kind, data, entryId = null, base = null }) {
  if (userId == null) return;
  write(userId, [...readOutbox(userId), { id: crypto.randomUUID(), userId, kind, data, entryId, base, queuedAt: Date.now() }]);
}

export function removeQueued(userId, id) {
  write(userId, readOutbox(userId).filter((item) => item.id !== id));
}

// Clears the error marks so the next flush tries those items again.
export function markForRetry(userId) {
  write(userId, readOutbox(userId).map(({ error, status, conflict, gone, current, ...rest }) => rest));
}

// For logout: how many items are waiting, and wiping this user's local data.
export const waitingCount = (userId) => readOutbox(userId).length;
export function clearUserData(userId) {
  if (userId == null) return;
  // Exact outbox key (a prefix would also match user 12 when clearing user 1);
  // drafts and fix notes end their prefix with "-", so prefixes are safe there.
  const exact = outboxKey(userId);
  const prefixes = [`kra-draft-${userId}-`, `kra-fix-${userId}-`];
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key && (key === exact || prefixes.some((p) => key.startsWith(p)))) localStorage.removeItem(key);
  }
  window.dispatchEvent(new Event(OUTBOX_EVENT));
}

// Sends one entry. Throws (TypeError / AbortError) when there's no network or
// the server doesn't answer within 20 s.
//   New entry: POST { kind, data }. The server treats the same entry saved in
//   the last 10 minutes as already saved (duplicate:true), so a resend after a
//   lost response doesn't make a second row.
//   Edit: PATCH { data, partial:false, base? }. Without base it overwrites.
export async function sendEntry({ kind, data, entryId, base = null }, csrf) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const body = entryId ? { data, partial: false, ...(base ? { base } : {}) } : { kind, data };
    const response = await fetch(entryId ? `/api/entries/${entryId}` : "/api/entries", {
      method: entryId ? "PATCH" : "POST",
      headers: { "content-type": "application/json", "x-csrf-token": csrf },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const json = await response.json().catch(() => ({}));
    return { ...json, status: response.status, ok: response.ok && json.ok !== false };
  } finally {
    clearTimeout(timer);
  }
}

// 401 (logged out) and the 403s from the login/CSRF check mean "nothing will
// work right now": stop and try again later. Anything else is about this item.
const stopsQueue = (result) =>
  result.status === 401 || (result.status === 403 && (!result.code || result.code === "csrf" || result.code === "must_change"));

function errorFor(item, result) {
  if (result.conflict) return { error: "This entry was changed somewhere else after you edited it. Open it to check and save again.", conflict: true, current: result.current ?? null };
  if (result.status === 404 && item.entryId) return { error: "This entry was deleted. You can save it as a new one or discard it.", gone: true };
  const fieldErrors = result.errors ? Object.values(result.errors).filter(Boolean) : [];
  return { error: fieldErrors.length ? `${result.error ?? "Please fix"}: ${fieldErrors.join(", ")}` : result.error || "Could not save" };
}

let flushing = false;

async function runFlush(userId, csrf, retry) {
  for (const item of readOutbox(userId)) {
    if (item.error && !retry) continue; // waits for the user (Fix / Retry now)
    if (!readOutbox(userId).some((x) => x.id === item.id)) continue; // removed meanwhile
    let result;
    try {
      result = await sendEntry(item, csrf);
    } catch {
      return; // offline again, or no answer: try later
    }
    if (result.ok) removeQueued(userId, item.id);
    else if (stopsQueue(result)) return; // logged out / token changed: retry later
    else update(userId, item.id, { ...errorFor(item, result), status: result.status });
  }
}

// Sends everything waiting for this user. Only one tab sends at a time
// (navigator.locks); other tabs skip this round. Items the server rejects stay
// with an error so the user can fix them, and the rest are still sent.
// retry = also resend items that failed before ("Retry now").
export async function flushOutbox(userId, csrf, { retry = false } = {}) {
  if (userId == null || flushing || !navigator.onLine) return;
  flushing = true;
  try {
    if (retry) markForRetry(userId);
    if (navigator.locks?.request) {
      await navigator.locks.request(outboxKey(userId), { ifAvailable: true }, async (lock) => {
        if (lock) await runFlush(userId, csrf, retry);
      });
    } else {
      await runFlush(userId, csrf, retry);
    }
  } catch {
    // never let a background send crash the page
  } finally {
    flushing = false;
  }
}
