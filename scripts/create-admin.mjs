// npm run create-admin -- "Full Name" email@company.com [template name]
// Creates the first admin (or makes an existing user admin) with a random
// temporary password, printed once. They must change it at first login.
import "dotenv/config";
import { randomBytes } from "node:crypto";
import mysql from "mysql2/promise";
import { hashPassword } from "../src/server/password.js";

const [name, rawEmail, templateName] = process.argv.slice(2);
const email = rawEmail?.trim().toLowerCase();
if (!name || !email || !email.includes("@")) {
  console.error('Usage: npm run create-admin -- "Full Name" email@company.com ["Preset name"]');
  process.exit(1);
}

function kraYear(date = new Date()) {
  const start = date.getMonth() + 1 >= 4 ? date.getFullYear() : date.getFullYear() - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

const connection = await mysql.createConnection({ uri: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true }, timezone: "Z" });
try {
  const password = randomBytes(9).toString("base64url");
  const hash = await hashPassword(password);
  const [[existing]] = await connection.query("SELECT id FROM users WHERE email = ?", [email]);
  let userId;
  if (existing) {
    userId = existing.id;
    await connection.query("UPDATE users SET role = 'admin', is_active = TRUE, password_hash = ?, must_change_password = TRUE WHERE id = ?", [hash, userId]);
    await connection.query("DELETE FROM sessions WHERE user_id = ?", [userId]);
    console.log(`✓ ${email} is now an admin with a new temporary password`);
  } else {
    const [r] = await connection.query(
      "INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES (?, ?, ?, 'admin', TRUE)",
      [name, email, hash]
    );
    userId = r.insertId;
    console.log(`✓ Created admin ${name} <${email}>`);
  }

  const [[template]] = templateName ? await connection.query("SELECT id, name FROM templates WHERE name = ? AND owner_user_id IS NULL ORDER BY id LIMIT 1", [templateName]) : [[null]];
  if (!templateName) {
    console.log("✓ No preset given: set up the KRA under My KRA after logging in.");
  } else if (template) {
    await connection.query(
      "INSERT INTO user_kra (user_id, kra_year, template_id) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE template_id = VALUES(template_id)",
      [userId, kraYear(), template.id]
    );
    console.log(`✓ KRA ${kraYear()} uses template "${template.name}"`);
  } else {
    console.log(`! No template named "${templateName}"; assign one in Admin → Users.`);
  }
  console.log(`\nTemporary password: ${password}\n(You will be asked to change it after logging in.)`);
} finally {
  await connection.end();
}
