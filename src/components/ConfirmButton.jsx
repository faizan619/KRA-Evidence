"use client";

// A submit button that asks "Are you sure?" first. Use inside a <form>.
export default function ConfirmButton({ message, children, ...props }) {
  return (
    <button {...props} onClick={(e) => { if (!confirm(message)) e.preventDefault(); }}>
      {children}
    </button>
  );
}
