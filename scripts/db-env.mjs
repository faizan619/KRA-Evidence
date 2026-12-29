// Loads environment files the same way Next.js does, so scripts use the same
// database as the app:
//
//   npm run <script>             -> development files (.env.development.local …)
//                                   = your LOCAL database
//   npm run <script> -- --prod   -> production files (.env.production.local …)
//                                   = the PRODUCTION database (TiDB)
//
// Import this first in every script that touches the database.
import nextEnv from "@next/env";
import { dbTarget, sslFor } from "../src/lib/dbTarget.js";

export const PROD = process.argv.includes("--prod");
// Positional arguments without the --prod flag.
export const args = process.argv.slice(2).filter((a) => a !== "--prod");

nextEnv.loadEnvConfig(process.cwd(), !PROD, { info() {}, error: console.error });

if (!process.env.DATABASE_URL) {
  console.error(
    PROD
      ? "DATABASE_URL is missing for production. Put it in .env.production.local (see .env.example)."
      : "DATABASE_URL is missing for local work. Put it in .env.development.local (see .env.example)."
  );
  process.exit(1);
}

export const target = dbTarget(process.env.DATABASE_URL);
console.log(`→ Using the ${target.label}`);

// mysql2 options for this database.
export function dbOptions(extra = {}) {
  return { uri: process.env.DATABASE_URL, ssl: sslFor(process.env.DATABASE_URL), timezone: "Z", ...extra };
}
