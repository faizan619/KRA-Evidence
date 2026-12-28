"use client";
import { useActionState, useState } from "react";
import { login } from "./actions";

export default function LoginForm({ csrf, next = "" }) {
  const [state, action, pending] = useActionState(login, null);
  const [show, setShow] = useState(false);
  // Controlled, so the email stays filled in after an error.
  const [email, setEmail] = useState("");
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="csrf_token" value={csrf} />
      {next && <input type="hidden" name="next" value={next} />}
      <div>
        <label className="label" htmlFor="email">Work email</label>
        <input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          required
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@company.com"
          aria-invalid={state?.error ? true : undefined}
          aria-describedby={state?.error ? "login-error" : undefined}
          className="field"
        />
      </div>
      <div>
        <div className="mb-1 flex items-baseline justify-between">
          <label className="text-sm font-medium text-gray-700" htmlFor="password">Password</label>
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            className="-mr-2 min-h-8 rounded px-2 py-1 text-xs font-medium text-brand hover:underline"
            aria-controls="password"
            aria-pressed={show}
            aria-label={show ? "Hide password" : "Show password"}
          >
            {show ? "Hide" : "Show"}
          </button>
        </div>
        <input
          id="password"
          name="password"
          type={show ? "text" : "password"}
          autoComplete="current-password"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={200}
          aria-invalid={state?.error ? true : undefined}
          aria-describedby={state?.error ? "login-error" : undefined}
          className="field"
        />
      </div>
      {state?.error && <p id="login-error" role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      <button className="btn-primary w-full py-3 text-base" disabled={pending}>{pending ? "Logging in…" : "Log in"}</button>
      <p className="text-center text-xs text-gray-500">You&apos;ll stay logged in on this device for 30 days.</p>
    </form>
  );
}
