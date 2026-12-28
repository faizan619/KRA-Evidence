"use client";
import { createContext, useContext } from "react";

const CsrfContext = createContext("");
// The logged-in user's id, so things kept in this browser (offline outbox,
// drafts) are kept per account and never sent to someone else's.
const UserIdContext = createContext(null);

export function CsrfProvider({ token, userId = null, children }) {
  return (
    <CsrfContext.Provider value={token}>
      <UserIdContext.Provider value={userId}>{children}</UserIdContext.Provider>
    </CsrfContext.Provider>
  );
}

export const useCsrf = () => useContext(CsrfContext);
export const useUserId = () => useContext(UserIdContext);

export function CsrfField() {
  return <input type="hidden" name="csrf_token" value={useCsrf()} />;
}
