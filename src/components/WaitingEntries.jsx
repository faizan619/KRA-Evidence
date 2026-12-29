"use client";
import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { FORMS, formatDate, todayIso } from "@/lib/forms";
import { useCsrf, useUserId } from "./Csrf";
import {
  LEGACY_KEY, OUTBOX_EVENT, draftKey, fixKey, flushOutbox, rawOutbox, readLegacyOutbox, readOutbox, removeLegacy, removeQueued,
} from "@/lib/outbox";

const subscribe = (cb) => {
  window.addEventListener(OUTBOX_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(OUTBOX_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};
const getRaw = (userId) => `${rawOutbox(userId)}\n${localStorage.getItem(LEGACY_KEY) || "[]"}`;
const EMPTY = "[]\n[]";

// Puts queued data into the new-entry draft, asking before replacing one.
function toDraft(userId, item) {
  const key = draftKey(userId, item.kind);
  let existing = null;
  try {
    existing = JSON.parse(localStorage.getItem(key) || "null");
  } catch {}
  // Only ask when the draft holds something typed (not just default dates/status).
  const typed = existing && FORMS[item.kind]?.fields.some((f) => existing[f.key] && f.type !== "date" && existing[f.key] !== f.default);
  if (typed && !confirm("You have an unsaved new entry of this kind. Replace it with this one?")) return false;
  localStorage.setItem(key, JSON.stringify(item.data ?? {}));
  return true;
}

// Entries saved offline that haven't reached the server yet (this account's
// only), plus any left by an older version of the app that can't be tied to
// an account (never sent automatically).
export default function WaitingEntries() {
  const userId = useUserId();
  const csrf = useCsrf();
  const [retrying, setRetrying] = useState(false);
  const raw = useSyncExternalStore(subscribe, () => getRaw(userId), () => EMPTY);
  const items = raw === EMPTY ? [] : readOutbox(userId);
  const legacy = raw === EMPTY ? [] : readLegacyOutbox();
  if (items.length === 0 && legacy.length === 0) return null;
  const failed = items.filter((i) => i.error).length;

  async function retry() {
    setRetrying(true);
    await flushOutbox(userId, csrf, { retry: true });
    setRetrying(false);
  }

  // Fix: an edit opens the entry itself with the queued changes put back;
  // a new entry (or an edit whose entry was deleted) opens the new form.
  function fixHref(item) {
    return item.entryId && !item.gone ? `/entries/${item.kind}/${item.entryId}` : `/entries/${item.kind}/new`;
  }
  function onFix(event, item) {
    if (item.entryId && !item.gone) {
      // Only the fields the user changed offline (compared with the data the
      // edit started from), so changes made elsewhere since are kept.
      const data = item.data ?? {};
      const base = item.base && typeof item.base === "object" ? item.base : null;
      const changed = base
        ? Object.fromEntries(
            [...new Set([...Object.keys(data), ...Object.keys(base)])]
              .filter((k) => (data[k] ?? "") !== (base[k] ?? ""))
              .map((k) => [k, data[k] ?? ""])
          )
        : data;
      sessionStorage.setItem(fixKey(userId, item.entryId), JSON.stringify(changed));
    } else if (!toDraft(userId, item)) {
      event.preventDefault();
      return;
    }
    removeQueued(userId, item.id);
  }

  return (
    <section className="card mb-4 border-amber-200 bg-amber-50/50 p-4">
      {items.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-amber-900">Waiting to be sent ({items.length})</h2>
            {failed > 0 && (
              <button type="button" onClick={retry} disabled={retrying} className="btn-secondary px-3 py-1.5 text-xs">
                {retrying ? "Sending…" : "Retry now"}
              </button>
            )}
          </div>
          <ul className="mt-2 divide-y divide-amber-100">
            {items.map((item) => {
              const form = FORMS[item.kind];
              return (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className={`pill ${item.entryId ? "tone-info" : "tone-muted"}`}>{item.entryId ? "Edit" : "New"}</span>
                      <span className="truncate font-medium">{item.data?.[form?.titleField] || form?.singular}</span>
                    </span>
                    <span className={`mt-0.5 block text-xs ${item.error ? "text-red-600" : "text-gray-500"}`}>{item.error ?? `${form?.label} · saved ${formatDate(todayIso(new Date(item.queuedAt)))}`}</span>
                  </span>
                  {item.error && (
                    <span className="flex shrink-0 gap-2">
                      <Link href={fixHref(item)} onClick={(e) => onFix(e, item)} className="btn-secondary px-3 py-1.5 text-xs">
                        {item.entryId && !item.gone ? "Open entry" : item.gone ? "Save as new" : "Fix"}
                      </Link>
                      <button type="button" onClick={() => confirm("Discard this entry?") && removeQueued(userId, item.id)} className="btn-danger px-3 py-1.5 text-xs">Discard</button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {legacy.length > 0 && (
        <div className={items.length ? "mt-3 border-t border-amber-200 pt-3" : ""}>
          <h2 className="font-semibold text-amber-900">Saved on this device earlier ({legacy.length})</h2>
          <p className="mt-0.5 text-xs text-amber-900/80">An older version of the app kept these without noting whose they are, so they aren&apos;t sent by themselves. If they&apos;re yours, open each one and save it; otherwise discard it.</p>
          <ul className="mt-2 divide-y divide-amber-100">
            {legacy.map((item) => {
              const form = FORMS[item.kind];
              if (!form) return null;
              return (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 truncate font-medium">{item.data?.[form.titleField] || form.singular}</span>
                  <span className="flex shrink-0 gap-2">
                    <Link
                      href={`/entries/${item.kind}/new`}
                      onClick={(e) => (toDraft(userId, item) ? removeLegacy(item.id) : e.preventDefault())}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      Open as new
                    </Link>
                    <button type="button" onClick={() => confirm("Discard this entry?") && removeLegacy(item.id)} className="btn-danger px-3 py-1.5 text-xs">Discard</button>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
