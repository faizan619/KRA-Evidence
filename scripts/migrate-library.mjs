// One-time update (26 Dec 2026), safe to run again:
// - links every existing preset point to its KPI library entry
// - renames the two first presets and adds Affan's preset.
// Entries are not touched.
import "dotenv/config";
import mysql from "mysql2/promise";
import { PRESETS, expandPreset, matchPoint, evidenceOf } from "../src/lib/kpiLibrary.js";

const db = await mysql.createConnection({ uri: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true }, timezone: "Z" });
try {
  await db.beginTransaction();
  const renames = [["Software Developer", PRESETS[0]], ["Developer (Ashwin's KRA)", PRESETS[1]]];
  for (const [oldName, preset] of renames) {
    const [r] = await db.query("UPDATE templates SET name = ?, description = ? WHERE name = ? AND owner_user_id IS NULL", [preset.name, preset.description, oldName]);
    if (r.affectedRows) console.log(`✓ Renamed "${oldName}" → "${preset.name}"`);
  }

  const [points] = await db.query("SELECT p.id, p.text, p.target FROM template_points p JOIN templates t ON t.id = p.template_id WHERE p.lib_key IS NULL");
  let linked = 0;
  for (const p of points) {
    const lib = matchPoint(p.text);
    if (!lib) { console.log(`  ? custom point kept: ${p.text.slice(0, 60)}`); continue; }
    const ev = evidenceOf(lib.key);
    await db.query("UPDATE template_points SET lib_key = ?, form_key = ?, types = ?, rule = ? WHERE id = ?", [ev.lib_key, ev.form_key, ev.types ? JSON.stringify(ev.types) : null, ev.rule, p.id]);
    linked++;
  }
  console.log(`✓ Linked ${linked} point(s) to the library`);

  for (const preset of PRESETS) {
    const [[exists]] = await db.query("SELECT id FROM templates WHERE name = ? AND owner_user_id IS NULL", [preset.name]);
    if (exists) continue;
    const t = expandPreset(preset);
    const [tr] = await db.query("INSERT INTO templates (name, description) VALUES (?, ?)", [t.name, t.description]);
    for (const [si, s] of t.sections.entries()) {
      const [sr] = await db.query("INSERT INTO template_sections (template_id, name, weight, position) VALUES (?, ?, ?, ?)", [tr.insertId, s.name, s.weight, si]);
      for (const [pi, p] of s.points.entries()) {
        await db.query("INSERT INTO template_points (template_id, section_id, position, text, lib_key, form_key, types, rule, target) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          [tr.insertId, sr.insertId, pi, p.text, p.lib_key, p.form_key, p.types ? JSON.stringify(p.types) : null, p.rule, p.target]);
      }
    }
    console.log(`✓ Added preset "${t.name}"`);
  }
  await db.commit();
} catch (e) {
  await db.rollback();
  console.error("✖", e.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
