"use client";
import { useActionState, useState } from "react";
import { changePassword } from "./actions";
import { CsrfField } from "@/components/Csrf";

export default function PasswordForm({ email = "", first = false }) {
  // All three fields are controlled, so they keep what was typed when the
  // server says no; they are emptied only after a successful change.
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [state, action, pending] = useActionState(changePassword, null);
  // Empty the fields once per successful change (adjusting state while
  // rendering, the React way, instead of in an effect).
  const [cleared, setCleared] = useState(null);
  if (state?.ok && state !== cleared) {
    setCleared(state);
    setCurrent("");
    setNext("");
    setConfirm("");
  }
  const type = show ? "text" : "password";
  const longEnough = next.length >= 8;
  const matches = confirm.length > 0 && next === confirm;
  const errorFor = (field) => (state?.error && state.field === field ? "pw-error" : undefined);
  const describe = (...ids) => ids.filter(Boolean).join(" ") || undefined;

  return (
    <form action={action} className="space-y-3">
      <CsrfField />
      {/* Lets password managers save the new password under the right account. */}
      <input type="email" name="username" autoComplete="username" value={email} hidden readOnly />
      <div>
        <label className="label" htmlFor="current">{first ? "Temporary password (from your admin)" : "Current password"}</label>
        <input
          id="current"
          name="current"
          type={type}
          autoComplete="current-password"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={200}
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          aria-invalid={errorFor("current") ? true : undefined}
          aria-describedby={errorFor("current")}
          className="field"
        />
      </div>
      <div>
        <label className="label" htmlFor="next">New password</label>
        <input
          id="next"
          name="next"
          type={type}
          autoComplete="new-password"
          autoCapitalize="none"
          spellCheck={false}
          minLength={8}
          maxLength={200}
          required
          value={next}
          onChange={(e) => setNext(e.target.value)}
          aria-invalid={errorFor("next") ? true : undefined}
          aria-describedby={describe("next-hint", errorFor("next"))}
          className="field"
        />
        <p id="next-hint" className={`mt-1 text-xs ${next && !longEnough ? "text-amber-700" : longEnough ? "text-emerald-700" : "text-gray-500"}`}>
          {longEnough ? "✓ " : ""}At least 8 characters. Not only spaces, and not something easy like 12345678.
        </p>
      </div>
      <div>
        <label className="label" htmlFor="confirm">Type the new password again</label>
        <input
          id="confirm"
          name="confirm"
          type={type}
          autoComplete="new-password"
          autoCapitalize="none"
          spellCheck={false}
          minLength={8}
          maxLength={200}
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          aria-invalid={errorFor("confirm") || (confirm && !matches) ? true : undefined}
          aria-describedby={describe(confirm ? "confirm-hint" : null, errorFor("confirm"))}
          className="field"
        />
        {confirm && <p id="confirm-hint" className={`mt-1 text-xs ${matches ? "text-emerald-700" : "text-amber-700"}`}>{matches ? "✓ Passwords match" : "Doesn't match yet"}</p>}
      </div>
      <label className="flex min-h-8 items-center gap-2 text-sm text-gray-600">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4" /> Show passwords
      </label>
      {state?.error && <p id="pw-error" role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state?.message && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.message}</p>}
      <button className="btn-primary w-full sm:w-auto" disabled={pending}>
        {pending ? "Saving…" : first ? "Save and continue" : "Change password"}
      </button>
    </form>
  );
}
