// End-to-end test against a running server (creates and removes a test user):
//   npm run test:e2e -- http://localhost:3100
import "dotenv/config";
import mysql from "mysql2/promise";
import ExcelJS from "exceljs";
import { hashPassword } from "../src/server/password.js";

const BASE = process.argv[2] ?? "http://localhost:3100";
const results = [];
const ok = (name, cond, extra = "") => { results.push([cond ? "PASS" : "FAIL", name, extra]); };

const db = await mysql.createConnection({ uri: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true }, timezone: "Z" });
const EMAIL = "e2e-test@example.invalid";
const PASSWORD = "Test-password-123";

async function cleanup() {
  const [[u]] = await db.query("SELECT id FROM users WHERE email = ?", [EMAIL]);
  if (!u) return;
  await db.query("DELETE FROM entries WHERE user_id = ?", [u.id]);
  await db.query("DELETE FROM sessions WHERE user_id = ?", [u.id]);
  await db.query("DELETE FROM user_kra WHERE user_id = ?", [u.id]);
  await db.query("DELETE FROM users WHERE id = ?", [u.id]);
}

class Browser {
  jar = {};
  async go(path, init = {}) {
    const headers = { ...(init.headers ?? {}), cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join("; ") };
    const res = await fetch(BASE + path, { ...init, headers, redirect: "manual" });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const [k, ...v] = pair.split("=");
      if (/max-age=0|expires=thu, 01 jan 1970/i.test(c)) delete this.jar[k]; else this.jar[k] = v.join("=");
    }
    return res;
  }
}

async function login(b, email, password) {
  const page = await (await b.go("/login")).text();
  const form = page.slice(page.indexOf("<form"), page.indexOf("</form>"));
  const fd = new FormData();
  for (const m of form.matchAll(/<input[^>]*>/g)) {
    const tag = m[0];
    const name = tag.match(/name="([^"]+)"/)?.[1];
    if (!name || !/type="hidden"/.test(tag)) continue;
    fd.append(name, (tag.match(/value="([^"]*)"/)?.[1] ?? "").replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
  }
  fd.append("email", email);
  fd.append("password", password);
  return b.go("/login", { method: "POST", body: fd });
}

try {
  await cleanup();
  const [[tpl]] = await db.query("SELECT id FROM templates WHERE name = ?", ["Developer (Ashwin, Karunakar, Sachin)"]);
  const [u] = await db.query("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES ('E2E Tester', ?, ?, 'staff', FALSE)", [EMAIL, await hashPassword(PASSWORD)]);
  await db.query("INSERT INTO user_kra (user_id, kra_year, template_id) VALUES (?, '2026-27', ?)", [u.insertId, tpl.id]);

  const anon = new Browser();
  {
    const [nu] = await db.query("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES ('E2E NoKra', ?, ?, 'staff', FALSE)", ["e2e-nokra@example.invalid", await hashPassword(PASSWORD)]);
    const nb = new Browser();
    await login(nb, "e2e-nokra@example.invalid", PASSWORD);
    const r = await nb.go("/dashboard");
    ok("user without KRA is sent to My KRA", r.status === 307 && r.headers.get("location")?.includes("/my-kra"), `${r.status} ${r.headers.get("location")}`);
    const page = await (await nb.go("/my-kra")).text();
    ok("My KRA setup page renders", page.includes("Paste your KRA table") && page.includes("Developer (Affan)"));
    for (const t of ["sessions", "user_kra"]) await db.query(`DELETE FROM ${t} WHERE user_id = ?`, [nu.insertId]);
    await db.query("DELETE FROM users WHERE id = ?", [nu.insertId]);
  }
  const r0 = await anon.go("/dashboard");
  ok("logged-out /dashboard redirects to /login", r0.status === 307 && r0.headers.get("location")?.includes("/login"), r0.status);
  ok("security headers present", Boolean(r0.headers.get("content-security-policy")));
  const m = await anon.go("/manifest.webmanifest");
  const manifest = await m.json();
  ok("manifest served", m.status === 200 && manifest.display === "standalone" && manifest.icons.length === 3);
  const sw = await anon.go("/sw.js");
  ok("service worker served", sw.status === 200);

  const b = new Browser();
  const bad = await login(b, EMAIL, "wrong-password");
  const badText = await bad.text();
  ok("wrong password rejected", !b.jar.kra_session && /Wrong email or password/.test(badText), bad.status);
  const good = await login(b, EMAIL, PASSWORD);
  ok("login sets session", Boolean(b.jar.kra_session), `${good.status} ${good.headers.get("x-action-redirect") ?? good.headers.get("location") ?? ""}`);

  const dash = await (await b.go("/dashboard")).text();
  ok("dashboard renders", dash.includes("Your KPI points") && dash.includes("Developer (Ashwin, Karunakar, Sachin)"));
  ok("dashboard: Ashwin has no architecture point", !dash.includes("Design and implement scalable"));

  const newWl = await (await b.go("/entries/worklog/new")).text();
  ok("work log form: no Complex Feature for Ashwin", !newWl.includes("Complex Feature") && newWl.includes("Issue / Bug"));

  const csrf = b.jar.kra_csrf;
  const post = (body, token = csrf) => b.go("/api/entries", { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": token }, body: JSON.stringify(body) });
  const today = new Date().toISOString().slice(0, 10);
  let r = await post({ kind: "worklog", data: { project: "TEST", type: "Task", description: "x", start_date: today, status: "In Progress" } }, "wrong");
  ok("API rejects bad CSRF token", r.status === 403, r.status);
  r = await post({ kind: "worklog", data: { project: "TEST", type: "Complex Feature", description: "x", start_date: today, status: "In Progress" } });
  ok("API rejects type not in KRA", r.status === 422, r.status);
  r = await post({ kind: "worklog", data: { project: "TEST", type: "Task", start_date: today, status: "In Progress" } });
  const missing = await r.json();
  ok("API reports missing required field", r.status === 422 && missing.errors?.description, JSON.stringify(missing.errors));
  r = await post({ kind: "worklog", data: { project: "TEST", type: "Task", description: "E2E task", start_date: "2026-12-14", expected_end: "2026-12-16", status: "In Progress", proof_url: "https://example.com/x" } });
  const created = await r.json();
  ok("API creates work log", r.status === 201 && created.id, r.status);
  r = await b.go(`/api/entries/${created.id}`, { method: "PATCH", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ partial: true, data: { status: "Completed", actual_end: "2026-12-18" } }) });
  ok("API quick status change", (await r.json()).ok === true);
  await post({ kind: "selfdev", data: { date: today, type: "Improvement", title: "E2E idea", status: "Suggested", proof_url: "mail 1" } });

  const [[row]] = await db.query("SELECT DATE_FORMAT(entry_date,'%Y-%m-%d') d, status, has_proof, kra_year FROM entries WHERE id = ?", [created.id]);
  ok("stored date/status/year correct", row.d === "2026-12-14" && row.status === "Completed" && row.has_proof === 1 && row.kra_year === "2026-27", JSON.stringify(row));

  const list = await (await b.go("/entries/worklog")).text();
  ok("entries list shows entry", list.includes("E2E task"));
  const dash2 = await (await b.go("/dashboard")).text();
  ok("dashboard: late task counted", dash2.includes("1 late"));
  ok("dashboard: idea target met (not in to-do list)", dash2.includes("Suggestions for improvements") && !dash2.includes(">Suggestions for improvements or automation (1 annually).</p>"));

  const xl = await b.go("/api/export");
  const buf = Buffer.from(await xl.arrayBuffer());
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const names = wb.worksheets.map((w) => w.name);
  ok("export has summary + 6 form sheets", xl.status === 200 && names[0] === "Summary" && names.length === 7, names.join(", "));
  const wl = wb.getWorksheet("Work Logs");
  const header = wl.getRow(1).values.slice(1);
  const onTimeCol = header.indexOf("On time? (auto)") + 1;
  ok("export work log row + on-time column", wl.getRow(2).getCell(onTimeCol).value === "Late", String(wl.getRow(2).getCell(onTimeCol).value));
  ok("export type dropdown excludes Complex Feature", !String(wl.getCell("B2").dataValidation?.formulae?.[0]).includes("Complex"), wl.getCell("B2").dataValidation?.formulae?.[0]);

  const adm = await b.go("/admin/users");
  ok("staff blocked from admin", adm.status === 307 && adm.headers.get("location")?.includes("/dashboard"), adm.status);
  const other = await b.go("/dashboard?user=1");
  const otherHtml = await other.text();
  ok("staff can't view others (?user ignored)", otherHtml.includes("Hi, E2E") && !otherHtml.includes("read-only"));

  // Switch the same user to Affan's preset: forms follow the KRA.
  const [[affan]] = await db.query("SELECT id FROM templates WHERE name = 'Developer (Affan)' AND owner_user_id IS NULL");
  await db.query("UPDATE user_kra SET template_id = ? WHERE user_id = ?", [affan.id, u.insertId]);
  const affanWl = await (await b.go("/entries/worklog/new")).text();
  ok("Affan: work log types are Task and Issue / Bug only", affanWl.includes("Issue / Bug") && !affanWl.includes("Complex Feature") && !affanWl.includes("Architecture Design"));
  const affanReview = await (await b.go("/entries/review/new")).text();
  ok("Affan: code review offers only 'My code was reviewed'", affanReview.includes("My code was reviewed") && !affanReview.includes("Reviewed others&#x27;") && !affanReview.includes("Reviewed others'"));
  const affanTeam = await (await b.go("/entries/team/new")).text();
  ok("Affan: team form only Knowledge Sharing", affanTeam.includes("Knowledge Sharing") && !affanTeam.includes("Guide Junior"));
  r = await post({ kind: "team", data: { type: "Guide Junior", details: "x", given_date: today } });
  ok("Affan: API rejects Guide Junior", r.status === 422, r.status);
  const affanDash = await (await b.go("/dashboard")).text();
  ok("Affan: dashboard shows his sections", affanDash.includes("Code Quality, Testing &amp; Debugging") && !affanDash.includes("Mentorship"));

  r = await b.go(`/api/entries/${created.id}`, { method: "DELETE", headers: { "x-csrf-token": csrf } });
  ok("API deletes entry", (await r.json()).ok === true);
  r = await b.go(`/api/entries/${created.id}`, { method: "DELETE", headers: { "x-csrf-token": csrf } });
  ok("deleted entry gone", r.status === 404);
} catch (e) {
  ok("test crashed", false, e.stack);
} finally {
  await cleanup();
  await db.end();
}
for (const [s, n, x] of results) console.log(s, n, x ? `(${x})` : "");
console.log(`\n${results.filter((r) => r[0] === "PASS").length}/${results.length} passed`);
