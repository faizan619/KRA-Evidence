// npm run db:copy-prod
// Copies the PRODUCTION data (TiDB) into your LOCAL database, replacing what
// is there. Production is only read. Login sessions and login rate limits are
// not copied. After the copy, sign in locally with your production email and
// password.
//
// Reads DATABASE_URL from .env.production.local (production) and
// .env.development.local (local).
import { readFileSync, existsSync } from "node:fs";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { dbTarget, sslFor } from "../src/lib/dbTarget.js";

const TABLES = ["users", "templates", "template_sections", "template_points", "user_kra", "entries", "entry_history"];
const NOT_COPIED = ["sessions", "rate_limits"];
const JSON_COLUMNS = new Set(["types", "overrides", "data", "changes"]);
const BATCH = 500;

function urlFrom(file) {
  if (!existsSync(file)) return null;
  return dotenv.parse(readFileSync(file)).DATABASE_URL ?? null;
}

const prodUrl = process.env.PROD_DATABASE_URL || urlFrom(".env.production.local");
const localUrl = urlFrom(".env.development.local");
if (!prodUrl || !localUrl) {
  console.error("Need DATABASE_URL in both .env.production.local (production) and .env.development.local (local).");
  process.exit(1);
}
const source = dbTarget(prodUrl);
const target = dbTarget(localUrl);
if (!target.local) {
  console.error(`Refusing: the target must be a local database, but it is the ${target.label}.`);
  process.exit(1);
}
if (source.local) {
  console.error("Refusing: the source is a local database. It should be production.");
  process.exit(1);
}
console.log(`→ From: ${source.label} (read only)`);
console.log(`→ To:   ${target.label} (replaced)`);

const options = (uri) => ({ uri, ssl: sslFor(uri), timezone: "Z", dateStrings: true, supportBigNumbers: true, bigNumberStrings: true });
const prod = await mysql.createConnection(options(prodUrl));
const local = await mysql.createConnection(options(localUrl));

try {
  await local.query("SET FOREIGN_KEY_CHECKS = 0");
  for (const table of [...TABLES, ...NOT_COPIED]) await local.query(`DELETE FROM \`${table}\``);

  for (const table of TABLES) {
    const [rows, fields] = await prod.query(`SELECT * FROM \`${table}\``);
    const columns = fields.map((f) => f.name);
    const values = rows.map((row) =>
      columns.map((c) => {
        const v = row[c];
        // JSON comes back parsed from TiDB: store it as JSON text again.
        return JSON_COLUMNS.has(c) && v !== null && typeof v === "object" ? JSON.stringify(v) : v;
      })
    );
    for (let i = 0; i < values.length; i += BATCH) {
      await local.query(
        `INSERT INTO \`${table}\` (${columns.map((c) => `\`${c}\``).join(", ")}) VALUES ?`,
        [values.slice(i, i + BATCH)]
      );
    }
    console.log(`✓ ${table}: ${rows.length} row${rows.length === 1 ? "" : "s"}`);
  }
  await local.query("SET FOREIGN_KEY_CHECKS = 1");

  // Check: every copied table has the same number of rows on both sides.
  for (const table of TABLES) {
    const [[a]] = await prod.query(`SELECT COUNT(*) AS n FROM \`${table}\``);
    const [[b]] = await local.query(`SELECT COUNT(*) AS n FROM \`${table}\``);
    if (String(a.n) !== String(b.n)) throw new Error(`${table}: production has ${a.n} rows, local has ${b.n}`);
  }
  console.log(`✓ Done. Not copied: ${NOT_COPIED.join(", ")}. Sign in locally with your production email and password.`);
} catch (error) {
  console.error("✖", error.message);
  process.exitCode = 1;
} finally {
  await prod.end();
  await local.end();
}
