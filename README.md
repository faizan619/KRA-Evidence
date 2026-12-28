# KRA Tracker

A phone-friendly web app (installable, works offline) where developers log the
evidence for their KRA points, see how well each KPI point is covered, and
download everything as an Excel file for their TL.

## How it works

- **KPI point library** (`src/lib/kpiLibrary.js`): every KPI point from the
  team's KRAs (22 so far), each tied to the evidence that proves it: which form
  records it, which entry types count, and how it is judged (count, on time,
  no bugs, planned, nothing to log).
- **My KRA**: each person builds their own KRA from the library. Easiest is to
  copy the KRA table from their Excel file and paste it: sections, weights,
  targets like "(2 annually)" and the matching points are filled in
  automatically. Anything unknown becomes a custom point where they choose the
  form. A live preview shows the forms, dropdown choices and Excel tabs they
  will get. New users are taken here at their first login.
- **Presets** (Admin → KRA presets): ready-made KRAs to start from, or to put
  someone on: "Software Developer (Faizan)", "Developer (Ashwin, Karunakar,
  Sachin)", "Developer (Affan)". Editing your own KRA never changes a preset
  (you get a personal copy).
- **Forms**: Work Logs, Team Guidance, GitHub, Risk & Review, Code Review, Self
  Development (`src/lib/forms.js`). A person only sees the forms and Type
  choices their KPI points use. Entries are matched to points when the
  dashboard is drawn, so changing a KRA never loses entries.
- **Dashboard**: KPI coverage, on-time / overdue tasks, a task timeline and
  monthly chart, with project and date filters. Admins can open anyone's
  dashboard (Admin → Team overview).
- **Excel**: "Download Excel" gives a Summary tab plus one tab per form the
  person uses, with dropdowns and auto columns.
- **Install / offline**: the browser's "Install" (Android/desktop) or Share →
  Add to Home Screen (iPhone). Entries saved without network are kept on the
  phone and sent automatically when back online.

**Adding a new kind of KPI point**: add it to `LIBRARY` in `kpiLibrary.js`
(text, form, types, rule and a `match` regex for the paste reader), and a
fixture + expectation in `tests/parser.test.mjs`.

## Setup

```bash
npm install
cp .env.example .env          # set DATABASE_URL (TiDB / MySQL)
npm run db:setup              # tables + the starting templates (safe to re-run)
npm run create-admin -- "Full Name" you@company.com   # then set up your KRA under My KRA
npm run dev                   # http://localhost:3000
```

`create-admin` prints a temporary password; you'll be asked to change it at
first login. Add everyone else from Admin → Users (same temporary-password flow).

Import rows from the old KRA Excel sheet (dry run first, then `--commit`):

```bash
npm run import-excel -- "C:/path/Faizan KRA Sheet.xlsx" you@company.com
npm run import-excel -- "C:/path/Faizan KRA Sheet.xlsx" you@company.com --commit
```

## Test

- `npm run test:parser`: the paste reader against the real KRAs in `tests/fixtures/`.
- With the app running: `npm run test:e2e -- http://localhost:3000` (creates
  temporary test users, checks login, KRA-specific forms, API, dashboard and
  export, then removes them).

## Deploy (Vercel)

Import the repo in Vercel, set `DATABASE_URL`, deploy. Run `npm run db:setup`
from your laptop whenever `database/schema.sql` changes.

## Code map

| Path | What |
|---|---|
| `src/lib/forms.js` | The six forms, validation, KRA year, work-log timing |
| `src/lib/coverage.js` | How each KPI point is judged |
| `src/lib/kpiLibrary.js` | KPI point library, paste reader, presets |
| `src/components/KraBuilder.jsx` | My KRA / preset builder with live preview |
| `src/server/` | DB pool, sessions, CSRF, rate limit, templates, entries |
| `src/app/api/` | Entry save/delete (used by forms and the offline queue), Excel export |
| `public/sw.js` | Service worker (offline pages, cache) |
| `scripts/` | db setup, create admin, Excel import, icon generator |
