"use client";
import { useEffect, useSyncExternalStore } from "react";
import { useCsrf, useUserId } from "./Csrf";
import { FORM_KEYS } from "@/lib/forms";
import { OUTBOX_EVENT, dropLegacyDrafts, flushOutbox, readOutbox } from "@/lib/outbox";

function subscribe(callback) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  window.addEventListener(OUTBOX_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
    window.removeEventListener(OUTBOX_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

// "online|waiting|failed" as one string so React can compare snapshots.
const snapshotFor = (userId) => {
  const items = readOutbox(userId);
  return `${navigator.onLine ? 1 : 0}|${items.length}|${items.filter((i) => i.error).length}`;
};

// Registers the service worker, sends entries saved offline, and shows a
// banner while offline or while entries are waiting.
export default function ClientRuntime() {
  const csrf = useCsrf();
  const userId = useUserId();
  const state = useSyncExternalStore(subscribe, () => snapshotFor(userId), () => "1|0|0");
  const [online, waiting, failed] = state.split("|").map(Number);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
    // Old drafts kept before they were per account: nobody can tell whose they are.
    dropLegacyDrafts(FORM_KEYS);
  }, []);

  // Only this user's items are ever sent (the outbox is kept per account).
  useEffect(() => {
    if (online && waiting > failed) flushOutbox(userId, csrf);
  }, [online, waiting, failed, csrf, userId]);

  if (online && waiting === 0) return null;
  return (
    <div className={`px-4 py-2 text-center text-xs font-medium ${online ? "bg-amber-100 text-amber-900" : "bg-gray-800 text-white"}`}>
      {!online && "You're offline. "}
      {waiting > 0 && `${waiting} entr${waiting === 1 ? "y" : "ies"} waiting to be sent`}
      {failed > 0 && ` · ${failed} need fixing (Entries → Waiting)`}
      {!online && waiting === 0 && "New entries will be saved on this phone."}
    </div>
  );
}
