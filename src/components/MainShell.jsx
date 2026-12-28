"use client";
import { usePathname } from "next/navigation";

// The page column. Most pages get a comfortable reading width; the Entries
// workbook sheets (/entries/<sheet>) use the full width like a spreadsheet.
// usePathname gives the same value on the server and in the browser.
const SHEET = /^\/entries\/[^/]+$/;

export default function MainShell({ children }) {
  const wide = SHEET.test(usePathname() ?? "");
  return (
    <main className={wide ? "w-full px-3 pt-4 pb-28 md:px-4 md:pt-6 md:pb-6" : "mx-auto w-full max-w-6xl px-4 pt-4 pb-28 md:px-8 md:pt-8 md:pb-10"}>
      {children}
    </main>
  );
}
