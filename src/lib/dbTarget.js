// Which database a DATABASE_URL points to, and the SSL it needs.
// Used by the app (src/server/db.js) and by the scripts in scripts/.
//
//   Local MySQL (localhost / 127.0.0.1): no SSL.
//   Anything else (TiDB Cloud in production): SSL with a verified certificate.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export function dbTarget(uri = "") {
  try {
    const url = new URL(uri);
    const local = LOCAL_HOSTS.has(url.hostname);
    return {
      local,
      label: `${local ? "LOCAL" : "PRODUCTION"} database ${url.pathname.slice(1) || "(none)"} on ${url.hostname}`,
    };
  } catch {
    return { local: false, label: "database (DATABASE_URL is not a valid URL)" };
  }
}

export function sslFor(uri) {
  return dbTarget(uri).local ? undefined : { rejectUnauthorized: true };
}
