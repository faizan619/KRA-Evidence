import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { query } from "@/server/db";

// Login limits, stored in the database so they hold across restarts and
// across Vercel instances.
export const LIMITS = {
  login: { limit: 10, windowSeconds: 15 * 60 }, // per account from one IP (and per user for the current-password check)
  loginIp: { limit: 50, windowSeconds: 15 * 60 }, // per IP, all accounts (an office behind one NAT shares it)
  loginAccount: { limit: 30, windowSeconds: 15 * 60 }, // per account from all IPs
};

const bucketFor = (action, key) => createHash("sha256").update(`${action}:${key}`).digest("hex");

let warnedNoIp = false;

// The client's IP, or "" when it can't be known.
// IMPORTANT: a deployment behind a reverse proxy you run (nginx, Caddy, a load
// balancer...) MUST set TRUST_PROXY=true, or every visitor looks the same and
// only the per-account limits apply. Never set it without such a proxy: then
// anyone could fake X-Forwarded-For. On Vercel it's not needed.
export async function clientIp() {
  const h = await headers();
  let ip = "";
  if (process.env.VERCEL) ip = h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
  // The last entry is the one our own proxy added; earlier ones come from the client.
  else if (process.env.TRUST_PROXY === "true") ip = h.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean).at(-1) || h.get("x-real-ip") || "";
  ip = ip.slice(0, 64);
  if (!ip && !warnedNoIp) {
    warnedNoIp = true;
    console.warn("[rateLimit] Client IP unknown: only per-account login limits apply. Set TRUST_PROXY=true when running behind a reverse proxy.");
  }
  return ip;
}

// The checks for one login attempt. With no known IP there's no IP-only
// bucket: one shared "unknown" bucket would let ten typos lock out everyone.
// (Key formats are kept as before so existing counters still apply.)
export async function loginChecks(email) {
  const ip = await clientIp();
  const ipKey = `ip:${ip || "unknown"}`;
  const checks = [["login", `${ipKey}|${email}`], ["loginAccount", email]];
  if (ip) checks.unshift(["loginIp", ipKey]);
  return checks;
}

// Counts this attempt in every bucket FIRST (one atomic upsert each), then
// reads the totals. Returns the seconds to wait when any bucket is over its
// limit (the attempt must then be refused), or 0 when allowed.
// Counting before checking means parallel requests can't slip past the limit.
export async function hit(checks) {
  let wait = 0;
  const now = new Date();
  for (const [action, key] of checks) {
    const { limit, windowSeconds } = LIMITS[action];
    const bucket = bucketFor(action, key);
    const windowFloor = new Date(now.getTime() - windowSeconds * 1000);
    await query(
      `INSERT INTO rate_limits (bucket, hits, window_start) VALUES (?, 1, ?)
       ON DUPLICATE KEY UPDATE
         hits = IF(window_start < ?, 1, hits + 1),
         window_start = IF(window_start < ?, VALUES(window_start), window_start)`,
      [bucket, now, windowFloor, windowFloor]
    );
    const rows = await query("SELECT hits, window_start FROM rate_limits WHERE bucket = ?", [bucket]);
    const row = rows[0];
    if (!row || row.hits <= limit) continue;
    const ends = new Date(row.window_start).getTime() + windowSeconds * 1000;
    wait = Math.max(wait, Math.max(1, Math.ceil((ends - now.getTime()) / 1000)));
  }
  return wait;
}

// After a successful attempt: forget the account's counters, and take this
// attempt back off the shared IP bucket (its earlier failures still count).
export async function clearAfterSuccess(checks) {
  const own = checks.filter(([action]) => action !== "loginIp").map(([action, key]) => bucketFor(action, key));
  if (own.length) await query("DELETE FROM rate_limits WHERE bucket IN (?)", [own]);
  for (const [action, key] of checks) {
    if (action === "loginIp") await query("UPDATE rate_limits SET hits = GREATEST(hits - 1, 0) WHERE bucket = ?", [bucketFor(action, key)]);
  }
}

export const waitMessage = (seconds) => `Too many attempts. Try again in ${Math.max(1, Math.round(seconds / 60))} min.`;
