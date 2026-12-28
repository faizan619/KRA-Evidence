// Plain Node module (no "server-only") so scripts/create-admin.mjs can reuse it.
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

// scrypt N=2^15, r=8, p=3: one of OWASP's recommended settings (32 MiB per
// hash, about 3x the work of the old N=2^14, p=1). Hashes made with older
// settings still verify and are upgraded at the next login (needsRehash).
const N = 32768;
const R = 8;
const P = 3;
const KEY_LENGTH = 64;
const MAX_MEMORY = 64 * 1024 * 1024; // Node's default limit (32 MiB) is just too small for N=2^15, r=8

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 200; // longer ones are refused, never cut short

const COMMON = new Set(["12345678", "123456789", "1234567890", "87654321", "11111111", "00000000", "password", "password1", "passw0rd", "qwertyui", "qwerty123", "abcdefgh", "iloveyou", "letmein1", "welcome1", "changeme"]);

// Why a new password can't be used, or null when it's fine.
export function newPasswordProblem(password, email = "") {
  if (password.length > MAX_PASSWORD_LENGTH) return `Use ${MAX_PASSWORD_LENGTH} characters or fewer.`;
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (!password.trim()) return "A password can't be only spaces.";
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/.test(password)) return "That password is too easy to guess. Pick another one.";
  if (email && lower === String(email).toLowerCase()) return "Don't use your email as your password.";
  return null;
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, KEY_LENGTH, { N, r: R, p: P, maxmem: MAX_MEMORY });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password, stored) {
  const [algorithm, n, r, p, salt, hash] = String(stored).split("$");
  if (algorithm !== "scrypt" || !salt || !hash) return false;
  // Only parameters this code could have written (never let a stored value demand huge memory).
  if (![16384, 32768].includes(Number(n)) || Number(r) !== 8 || ![1, 3].includes(Number(p))) return false;

  const expected = Buffer.from(hash, "base64");
  const actual = await scryptAsync(password, Buffer.from(salt, "base64"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: MAX_MEMORY,
  });
  return timingSafeEqual(actual, expected);
}

// True when the stored hash uses weaker settings than hashPassword does now.
export function needsRehash(stored) {
  const [, n, r, p] = String(stored).split("$");
  return Number(n) !== N || Number(r) !== R || Number(p) !== P;
}

// Spent on unknown accounts so login timing does not reveal which emails exist.
let dummyHash;
export async function verifyAgainstDummy(password) {
  dummyHash ??= await hashPassword("dummy-password-for-timing");
  await verifyPassword(password, dummyHash);
  return false;
}
