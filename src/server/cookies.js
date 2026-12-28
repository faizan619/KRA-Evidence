// Shared by proxy.js (which cannot import server-only modules) and server code.
// In production the "__Host-" prefix makes browsers require Secure + Path=/.
const PRODUCTION = process.env.NODE_ENV === "production";
export const cookieName = (name) => (PRODUCTION ? `__Host-${name}` : name);

export const SESSION_COOKIE = cookieName("kra_session");
export const CSRF_COOKIE = cookieName("kra_csrf");
export const CSRF_FIELD = "csrf_token";
export const CSRF_HEADER = "x-csrf-token";

export const baseCookieOptions = { httpOnly: true, sameSite: "lax", secure: PRODUCTION, path: "/" };

// The CSRF cookie lives as long as a session (30 days), so a browser restart
// doesn't leave open or cached pages holding a token that no longer matches.
export const csrfCookieOptions = { ...baseCookieOptions, maxAge: 60 * 60 * 24 * 30 };

export function generateToken(bytes = 32) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (b) => b.toString(16).padStart(2, "0")).join("");
}
