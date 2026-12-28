"use client";
import Icon from "@/components/Icon";
import { useUserId } from "@/components/Csrf";
import { waitingCount, clearUserData } from "@/lib/outbox";

// Before the form logs out: warns about entries not sent yet, clears this
// user's offline data (queued entries and drafts, so the next person on this
// phone can't see or send them) and the pages cached for offline use.
// Everything here touches browser storage, so it runs only on click.
export default function LogoutButton() {
  const userId = useUserId();

  function onClick(event) {
    try {
      const waiting = userId == null ? 0 : waitingCount(userId);
      if (waiting > 0) {
        const what = waiting === 1 ? "1 entry hasn't" : `${waiting} entries haven't`;
        if (!window.confirm(`${what} been sent yet. Log out anyway? They'll be deleted from this device.`)) {
          event.preventDefault();
          return;
        }
      }
      clearUserData(userId);
    } catch {
      // Storage unavailable (private mode etc.): logging out matters more.
    }
    navigator.serviceWorker?.controller?.postMessage("clear-pages");
  }

  return (
    <button type="submit" className="btn-danger w-full" onClick={onClick}>
      <Icon name="logout" /> Log out
    </button>
  );
}
