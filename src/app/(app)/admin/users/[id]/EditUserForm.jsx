"use client";
import { useActionState } from "react";
import { updateUser } from "../../actions";
import { CsrfField } from "@/components/Csrf";

export default function EditUserForm({ user, isSelf, hasKra, ownKra = false, presets }) {
  const [state, action, pending] = useActionState(updateUser, null);
  // After an error the action sends back what was typed; the key remounts the
  // form so the inputs show it again (React clears a form after its action).
  const v = state?.values ?? {};
  const role = v.role ?? user.role;

  // Ask before the changes that are hard to undo.
  function confirmRisky(e) {
    const f = e.currentTarget;
    const preset = presets.find((p) => String(p.id) === f.elements.preset_id?.value);
    if (preset && ownKra && !confirm(`${user.name} has their own KRA. Switch them to the preset "${preset.name}"? Their own KRA for this year will be deleted (entries stay).`)) {
      e.preventDefault();
      return;
    }
    const demoted = user.role === "admin" && f.querySelector('input[name="role"][value="staff"]')?.checked;
    const disabled = Boolean(user.is_active) && f.elements.is_active && !f.elements.is_active.checked;
    if (!isSelf && user.role === "admin" && (demoted || disabled) && !confirm(`${user.name} is an admin. ${disabled ? "Disable their account" : "Make them staff"}?`)) e.preventDefault();
  }
  return (
    <form key={state?.values ? JSON.stringify(state.values) : "saved"} action={action} onSubmit={confirmRisky} className="space-y-5">
      <CsrfField />
      <input type="hidden" name="id" value={user.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="name">Full name</label><input id="name" name="name" defaultValue={v.name ?? user.name} required maxLength={100} className="field" /></div>
        <div><label className="label" htmlFor="email">Work email</label><input id="email" name="email" type="email" defaultValue={v.email ?? user.email} required maxLength={190} className="field" /></div>
      </div>

      <fieldset disabled={isSelf}>
        <legend className="label">Access {isSelf && <span className="font-normal text-gray-400">(you can&apos;t change your own)</span>}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-gray-200 p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-50/60 has-[:disabled]:cursor-default has-[:disabled]:opacity-60">
            <input type="radio" name="role" value="staff" defaultChecked={role !== "admin"} className="mt-0.5" />
            <span><span className="block font-medium">Staff</span><span className="block text-xs text-gray-500">Logs their own KRA</span></span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-gray-200 p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-50/60 has-[:disabled]:cursor-default has-[:disabled]:opacity-60">
            <input type="radio" name="role" value="admin" defaultChecked={role === "admin"} className="mt-0.5" />
            <span><span className="block font-medium">Admin</span><span className="block text-xs text-gray-500">Also manages people and presets</span></span>
          </label>
        </div>
        <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-3 text-sm">
          <input type="checkbox" name="is_active" defaultChecked={v.is_active ?? Boolean(user.is_active)} className="mt-0.5 h-4 w-4" />
          <span>
            <span className="block font-medium">Account active</span>
            <span className="block text-xs text-gray-500">Untick to stop them logging in (signs them out). Their entries are kept.</span>
          </span>
        </label>
      </fieldset>

      {presets.length > 0 && (
        <div>
          <label className="label" htmlFor="preset_id">Switch their KRA to a preset <span className="font-normal text-gray-400">(optional)</span></label>
          <select id="preset_id" name="preset_id" defaultValue={v.preset_id ?? ""} className="field">
            <option value="">{hasKra ? "No, keep their current KRA" : "No, they'll set it up themselves"}</option>
            {presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <p className="mt-1 text-xs text-gray-500">Their entries stay; the dashboard re-checks them against the preset&apos;s points.</p>
        </div>
      )}

      {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state?.message && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">✓ {state.message}</p>}
      <button className="btn-primary w-full sm:w-auto sm:px-8" disabled={pending}>{pending ? "Saving…" : "Save changes"}</button>
    </form>
  );
}
