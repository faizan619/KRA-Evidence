// npm run db:setup
// Creates the tables (database/schema.sql, safe to re-run) and, the first time,
// adds the KRA templates from src/lib/seedTemplates.js.
import "dotenv/config";
import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";
import { SEED_TEMPLATES } from "../src/lib/seedTemplates.js";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing. Copy .env.example to .env and fill it in.");
  process.exit(1);
}

const connection = await mysql.createConnection({
  uri: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true },
  timezone: "Z",
  multipleStatements: true,
});

try {
  const sql = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
  await connection.query(sql);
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
