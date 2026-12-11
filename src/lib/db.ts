import { sql } from "@vercel/postgres";
import { ensureSchema } from "./server/pins-repo";

export { sql };

/**
 * Creates the pins table if it doesn't already exist, then adds the optional
 * columns (`ADD COLUMN IF NOT EXISTS`). Safe to run against a table that
 * already holds rows — nothing is dropped, renamed or rewritten.
 */
export async function ensurePinsTable() {
  await ensureSchema(sql);
}
