// npm run db:setup
// Creates the tables (database/schema.sql, safe to re-run) and, the first time,
// adds the KRA templates from src/lib/seedTemplates.js.
import { dbOptions } from "./db-env.mjs";
import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";
import { SEED_TEMPLATES } from "../src/lib/seedTemplates.js";

// Connect without a database first, so it can be created when missing
// (a fresh local MySQL has no kra_record yet).
const url = new URL(process.env.DATABASE_URL);
const dbName = decodeURIComponent(url.pathname.slice(1));
if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
  console.error("DATABASE_URL must end with a database name, e.g. …/kra_record");
  process.exit(1);
}
url.pathname = "/";
const connection = await mysql.createConnection(dbOptions({ uri: url.toString(), multipleStatements: true }));
await connection.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\``);
await connection.query(`USE \`${dbName}\``);

try {
  let sql = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
  // "ADD COLUMN IF NOT EXISTS" works on TiDB but not on MySQL: run those
  // separately, only when the column is missing.
  const addColumns = [];
  sql = sql.replace(/ALTER TABLE (\w+) ADD COLUMN IF NOT EXISTS (\w+) ([^;]+);/g, (_m, table, column, type) => {
    addColumns.push({ table, column, type });
    return "";
  });
  await connection.query(sql);
  for (const { table, column, type } of addColumns) {
    const [[{ n }]] = await connection.query(
      "SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?",
      [table, column]
    );
    if (Number(n) === 0) {
      await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${type}`);
      console.log(`✓ Added ${table}.${column}`);
    }
  }
  console.log("✓ Tables are up to date");

  const [[{ n }]] = await connection.query("SELECT COUNT(*) AS n FROM templates");
  if (n > 0) {
    console.log(`✓ ${n} template(s) already present, seeds skipped`);
  } else {
    await connection.beginTransaction();
    for (const template of SEED_TEMPLATES) {
      const [t] = await connection.query("INSERT INTO templates (name, description) VALUES (?, ?)", [template.name, template.description]);
      for (const [si, section] of template.sections.entries()) {
        const [s] = await connection.query(
          "INSERT INTO template_sections (template_id, name, weight, position) VALUES (?, ?, ?, ?)",
          [t.insertId, section.name, section.weight, si]
        );
        for (const [pi, point] of section.points.entries()) {
          await connection.query(
            "INSERT INTO template_points (template_id, section_id, position, text, lib_key, form_key, types, rule, target) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [t.insertId, s.insertId, pi, point.text, point.lib_key, point.form_key, point.types ? JSON.stringify(point.types) : null, point.rule, point.target]
          );
        }
      }
      console.log(`✓ Added template "${template.name}"`);
    }
    await connection.commit();
  }
} catch (error) {
  console.error("✖", error.message);
  process.exitCode = 1;
} finally {
  await connection.end();
}
