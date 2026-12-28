"use client";
import { useState } from "react";
import Icon from "@/components/Icon";

// Shows a new temporary password once, with buttons to copy just the password
// or a ready-to-send message (login link, email, password).
export default function TempPassword({ message, password, name, email }) {
  const [copied, setCopied] = useState(null);
  const copy = (what, text) => navigator.clipboard?.writeText(text).then(() => setCopied(what));

  function loginMessage() {
    const hello = name ? `Hi ${name.split(" ")[0]},` : "Hi,";
    return [
      hello,
      "",
      "Your KRA Tracker account is ready.",
      `Log in at: ${window.location.origin}/login`,
      email ? `Email: ${email}` : null,
      `Temporary password: ${password}`,
      "",
      "You'll be asked to choose your own password after logging in.",
    ].filter((line) => line !== null).join("\n");
  }

  return (
    <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
      <p>{message}</p>
      <code className="mt-2 block rounded-lg bg-white px-3 py-2 text-center font-mono text-lg tracking-wide select-all">{password}</code>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => copy("password", password)}>
          <Icon name="copy" className="h-4 w-4" /> {copied === "password" ? "Copied ✓" : "Copy password"}
        </button>
        <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => copy("message", loginMessage())}>
          <Icon name="copy" className="h-4 w-4" /> {copied === "message" ? "Copied ✓" : "Copy message"}
        </button>
      </div>
      <p className="mt-2 text-xs text-emerald-800/80">It won&apos;t be shown again. Send it privately (chat or in person).</p>
    </div>
  );
}
