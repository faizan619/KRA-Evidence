"use client";
import { useActionState } from "react";
import { resetPassword } from "../../actions";
import { CsrfField } from "@/components/Csrf";
import Icon from "@/components/Icon";
import TempPassword from "../TempPassword";

export default function ResetPasswordForm({ id }) {
  const [state, action, pending] = useActionState(resetPassword, null);
  if (state?.password) return <TempPassword message={state.message} password={state.password} name={state.name} email={state.email} />;
  return (
    <form action={action} onSubmit={(e) => { if (!confirm("Make a new temporary password? Their current password stops working.")) e.preventDefault(); }} className="space-y-3">
      <CsrfField />
      <input type="hidden" name="id" value={id} />
      {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      <button className="btn-secondary w-full" disabled={pending}><Icon name="key" /> {pending ? "Resetting…" : "Reset password"}</button>
    </form>
  );
}
