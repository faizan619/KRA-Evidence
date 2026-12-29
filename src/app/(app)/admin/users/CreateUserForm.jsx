"use client";
import { useActionState } from "react";
import { createUser } from "../actions";
import { CsrfField } from "@/components/Csrf";
import TempPassword from "./TempPassword";

export default function CreateUserForm({ presets }) {
  const [state, action, pending] = useActionState(createUser, null);
  // After an error the action sends back what was typed; the key remounts the
  // form so the inputs show it again (React clears a form after its action).
  const v = state?.values ?? {};
  return (
    <form key={state?.values ? JSON.stringify(state.values) : "blank"} action={action} className="space-y-4">
      <CsrfField />
      {state?.password && <TempPassword message={state.message} password={state.password} name={state.name} email={state.email} />}
      <div><label className="label" htmlFor="name">Full name</label><input id="name" name="name" required maxLength={100} defaultValue={v.name} className="field" placeholder="e.g. Priya Sharma" /></div>
      <div><label className="label" htmlFor="email">Work email</label><input id="email" name="email" type="email" required maxLength={190} defaultValue={v.email} className="field" placeholder="name@company.com" /></div>
      <div>
        <label className="label" htmlFor="template_id">Their KRA</label>
        <select id="template_id" name="template_id" defaultValue={v.template_id ?? ""} className="field">
          <option value="">They set it up themselves</option>
          {presets.map((t) => <option key={t.id} value={t.id}>Use preset: {t.name}</option>)}
        </select>
        <p className="mt-1 text-xs text-gray-500">Most people paste their KRA from Excel at first login. They can change it later.</p>
      </div>
      <fieldset>
        <legend className="label">Access</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-2 rounded-md border border-gray-200 p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-50/60">
            <input type="radio" name="role" value="staff" defaultChecked={v.role !== "admin"} className="mt-0.5" />
            <span><span className="block font-medium">Staff</span><span className="block text-xs text-gray-500">Logs their own KRA</span></span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 rounded-md border border-gray-200 p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-50/60">
            <input type="radio" name="role" value="admin" defaultChecked={v.role === "admin"} className="mt-0.5" />
            <span><span className="block font-medium">Admin</span><span className="block text-xs text-gray-500">Also manages people and presets</span></span>
          </label>
        </div>
      </fieldset>
      {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Creating…" : "Create account"}</button>
    </form>
  );
}
