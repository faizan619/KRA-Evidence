import "server-only";
import mysql from "mysql2/promise";
import { dbTarget, sslFor } from "@/lib/dbTarget";

// One shared pool (kept across hot reloads in dev). Always pass values as `?`
// parameters; mysql2 escapes them.
const globalForDb = globalThis;

// A new pool is made when DATABASE_URL changes (e.g. after editing
// .env.development.local while `next dev` runs).
const reuse = globalForDb.__kraPool && globalForDb.__kraPoolUrl === process.env.DATABASE_URL;
if (globalForDb.__kraPool && !reuse) globalForDb.__kraPool.end().catch(() => {});

export const pool = reuse
  ? globalForDb.__kraPool
  : mysql.createPool({
    uri: process.env.DATABASE_URL,
    ssl: sslFor(process.env.DATABASE_URL), // none for local MySQL, verified SSL for TiDB
    timezone: "Z",
    dateStrings: ["DATE"], // DATE columns come back as "yyyy-mm-dd"
    connectionLimit: 10,
    connectTimeout: 10_000,
    // Cloud databases drop idle connections silently. Keep them alive and
    // close idle ones early, so a request never waits on a dead socket.
    enableKeepAlive: true,
    keepAliveInitialDelay: 10_000,
    maxIdle: 2,
    idleTimeout: 60_000,
    typeCast(field, next) {
      if (field.type === "TINY" && field.length === 1) {
        const value = field.string();
        return value === null ? null : value === "1";
      }
      return next();
    },
  });

if (process.env.NODE_ENV !== "production") {
  if (!reuse) console.log(`[db] Using the ${dbTarget(process.env.DATABASE_URL).label}`);
  globalForDb.__kraPool = pool;
  globalForDb.__kraPoolUrl = process.env.DATABASE_URL;
}

const DEAD_CONNECTION = new Set(["ECONNRESET", "EPIPE", "PROTOCOL_CONNECTION_LOST", "ETIMEDOUT"]);

// Runs one statement on a pooled connection. A connection that failed is
// destroyed (not returned to the pool), so the next try gets a fresh one.
async function run(sql, params) {
  const connection = await pool.getConnection();
  try {
    const [result] = await connection.query({ sql, timeout: 30_000 }, params);
    connection.release();
    return result;
  } catch (error) {
    if (DEAD_CONNECTION.has(error?.code) || error?.fatal) connection.destroy();
    else connection.release();
    throw error;
  }
}

// SELECT returns rows; INSERT/UPDATE/DELETE return { insertId, affectedRows }.
// Reads that hit a dropped connection are retried (up to twice, on fresh connections).
export async function query(sql, params = []) {
  const retries = /^\s*select\b/i.test(sql) ? 2 : 0;
  for (let attempt = 0; ; attempt++) {
    try {
      return await run(sql, params);
    } catch (error) {
      if (attempt >= retries || !(DEAD_CONNECTION.has(error?.code) || error?.fatal)) throw error;
    }
  }
}

export async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] ?? null;
}

export async function transaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const q = async (sql, params = []) => (await connection.query(sql, params))[0];
    const result = await work(q);
    await connection.commit();
    connection.release();
    return result;
  } catch (error) {
    if (DEAD_CONNECTION.has(error?.code) || error?.fatal) {
      connection.destroy();
    } else {
      await connection.rollback().catch(() => {});
      connection.release();
    }
    throw error;
  }
}

export function json(value) {
  return typeof value === "string" ? JSON.parse(value) : value;
}

export const isDuplicateKeyError = (error) => error?.code === "ER_DUP_ENTRY";
