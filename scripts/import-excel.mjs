// npm run import-excel -- "<path to KRA Sheet.xlsx>" email@company.com [--commit]
// Copies the typed rows of the old KRA Excel sheet (or this app's own Excel
// download) into the app for that user. Without --commit it only shows what it
// would import. Same rules as Account > Import from Excel:
//   - all or nothing: if any row needs fixing, nothing is imported
//   - rows already here (same data) are skipped, so it is safe to run again
//   - only rows dated in the current KRA year (April to March) are imported
//   - every imported row gets a "create" line in its edit history
import "dotenv/config";
import ExcelJS from "exceljs";
import mysql from "mysql2/promise";
import { FORMS, allowedForms, kraYearOf, kraYearRange, summaryColumns, todayIso } from "../src/lib/forms.js";
import { describeErrors, fingerprint, looseKey, readWorkbook } from "../src/lib/excelImport.js";

const [file, rawEmail, flag] = process.argv.slice(2);
const commit = flag === "--commit";
if (!file || !rawEmail) {
  console.error('Usage: npm run import-excel -- "<file.xlsx>" email@company.com [--commit]');
  process.exit(1);
}

const parse = (v) => (typeof v === "string" ? JSON.parse(v) : v ?? {});

const connection = await mysql.createConnection({ uri: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true }, timezone: "Z" });
try {
  const email = rawEmail.trim().toLowerCase();
  const [[user]] = await connection.query("SELECT id, name FROM users WHERE email = ?", [email]);
  if (!user) throw new Error(`No user with email ${email}. Create them first.`);

  // The KRA of the current year, else the latest one (as the app does).
  const year = kraYearOf(todayIso());
  const range = kraYearRange(year);
  const [[kraRow]] = await connection.query(
    "SELECT template_id FROM user_kra WHERE user_id = ? ORDER BY kra_year = ? DESC, kra_year DESC LIMIT 1",
    [user.id, year]
  );
  if (!kraRow) throw new Error("This user has no KRA template yet.");
  const [points] = await connection.query("SELECT form_key, types, rule FROM template_points WHERE template_id = ?", [kraRow.template_id]);
  for (const p of points) if (typeof p.types === "string") p.types = JSON.parse(p.types);
  const forms = allowedForms(points);

  const [existing] = await connection.query("SELECT kind, data FROM entries WHERE user_id = ?", [user.id]);
  const seen = new Set();
  const loose = new Set();
  for (const e of existing) {
    const data = parse(e.data);
    seen.add(fingerprint(e.kind, data));
    loose.add(looseKey(e.kind, data));
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  let found = 0, skipped = 0, failed = 0, left = 0;
  const toSave = [];

  for (const sheet of readWorkbook(wb, points)) {
    const form = FORMS[sheet.kind];
    if (sheet.headerMissing) { console.warn(`  ! ${sheet.sheet}: no header row found in the first 30 rows, skipped`); continue; }
    if (!forms.includes(sheet.kind)) { console.warn(`  ! ${sheet.sheet}: not in this user's KRA, skipped`); continue; }
    if (sheet.unknown.length) console.warn(`  ! ${sheet.sheet}: columns not imported: ${sheet.unknown.join(", ")}`);
    for (const { row, data, errors } of sheet.rows) {
      found++;
      if (errors) {
        failed++;
        console.log(`  ✖ ${sheet.sheet} row ${row}: ${describeErrors(sheet.kind, errors).join("; ")}`);
        continue;
      }
      const date = data[form.dateField];
      if (date < range.from || date > range.to) { left++; console.log(`  - ${sheet.sheet} row ${row}: dated ${date}, outside KRA ${year}, left out`); continue; }
      const key = fingerprint(sheet.kind, data);
      if (seen.has(key)) { skipped++; console.log(`  = ${sheet.sheet} row ${row}: already here`); continue; }
      seen.add(key);
      if (loose.has(looseKey(sheet.kind, data))) { skipped++; console.log(`  = ${sheet.sheet} row ${row}: already here (changed in the app), left as it is`); continue; }
      console.log(`  → ${sheet.sheet} row ${row}: ${data[form.titleField]}`);
      toSave.push({ kind: sheet.kind, data, key });
    }
  }

  const summary = `${found} typed rows found · ${toSave.length} new · ${skipped} already there · ${left} outside KRA ${year} · ${failed} need fixing`;
  if (!commit) {
    console.log(`\n${summary}\nNothing written. Run again with --commit to import.`);
  } else if (failed) {
    console.log(`\n${summary}\nNothing imported: fix the rows marked ✖ first (all or nothing).`);
    process.exitCode = 1;
  } else if (!toSave.length) {
    console.log(`\n${summary}\nNothing new to import.`);
  } else {
    // One import at a time for this user (the app's import takes the same
    // named lock), then one transaction with the user row locked.
    const lockName = `kra-import:${user.id}`;
    const [[lock]] = await connection.query("SELECT GET_LOCK(?, 30) AS got", [lockName]).catch(() => [[{ got: 1 }]]);
    if (Number(lock?.got) !== 1) throw new Error("Another import for this user is running. Try again in a minute.");
    await connection.beginTransaction();
    let imported = [];
    try {
      await connection.query("SELECT id FROM users WHERE id = ? FOR UPDATE", [user.id]);
      const [before] = await connection.query("SELECT id, kind, data FROM entries WHERE user_id = ?", [user.id]);
      const oldIds = new Set(before.map((r) => Number(r.id)));
      const inDb = new Set(before.map((r) => fingerprint(r.kind, parse(r.data))));
      const fresh = toSave.filter((r) => !inDb.has(r.key));
      for (let i = 0; i < fresh.length; i += 200) {
        const rows = fresh.slice(i, i + 200).map(({ kind, data }) => {
          const c = summaryColumns(kind, data);
          return [user.id, kind, kraYearOf(c.entry_date), c.entry_date, c.project.slice(0, 120), c.entry_type.slice(0, 60), c.status.slice(0, 40), c.has_proof, JSON.stringify(data)];
        });
        await connection.query("INSERT INTO entries (user_id, kind, kra_year, entry_date, project, entry_type, status, has_proof, data) VALUES ?", [rows]);
      }
      const [after] = await connection.query("SELECT id, kind, data FROM entries WHERE user_id = ?", [user.id]);
      const idByKey = new Map(after.filter((r) => !oldIds.has(Number(r.id))).map((r) => [fingerprint(r.kind, parse(r.data)), Number(r.id)]));
      imported = fresh.map((r) => ({ ...r, id: idByKey.get(r.key) })).filter((r) => r.id);
      await connection.commit();
    } catch (error) {
      await connection.rollback().catch(() => {});
      throw new Error(`Import failed, nothing was saved: ${error.message}`);
    } finally {
      await connection.query("SELECT RELEASE_LOCK(?)", [lockName]).catch(() => {});
    }
    for (let i = 0; i < imported.length; i += 200) {
      const rows = imported.slice(i, i + 200).map((r) => [r.id, user.id, user.id, r.kind, "create", JSON.stringify(r.data)]);
      try {
        await connection.query("INSERT INTO entry_history (entry_id, user_id, actor_id, kind, action, changes) VALUES ?", [rows]);
      } catch (error) {
        console.warn(`  ! Edit history not recorded: ${error.message}`);
        break;
      }
    }
    console.log(`\n${summary}\n✓ Imported ${imported.length} rows.`);
  }
} catch (error) {
  console.error("✖", error.message);
  process.exitCode = 1;
} finally {
  await connection.end();
}
