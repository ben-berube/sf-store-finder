import { sql } from "@vercel/postgres";

export { sql };

/** Whether a Postgres connection is configured. Without it the app runs in preview mode. */
export function hasDatabase(): boolean {
  return Boolean(process.env.POSTGRES_URL);
}

/**
 * Creates the pins table if it doesn't already exist, then applies the
 * additive columns and the check-in history table. Every statement is
 * idempotent, and existing rows are left untouched (new columns are nullable).
 */
export async function ensurePinsTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS pins (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT,
      lat DOUBLE PRECISION NOT NULL,
      lng DOUBLE PRECISION NOT NULL,
      price TEXT,
      availability TEXT CHECK (availability IN ('in_stock', 'limited', 'out_of_stock')),
      flavors TEXT,
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    )
  `;
  await sql`ALTER TABLE pins ADD COLUMN IF NOT EXISTS last_verified_at TIMESTAMPTZ`;
  await sql`ALTER TABLE pins ADD COLUMN IF NOT EXISTS carries BOOLEAN`;
  await sql`ALTER TABLE pins ADD COLUMN IF NOT EXISTS category TEXT`;
  await sql`ALTER TABLE pins ADD COLUMN IF NOT EXISTS source_ref TEXT`;
  await sql`
    CREATE TABLE IF NOT EXISTS pin_checkins (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      pin_id UUID NOT NULL REFERENCES pins(id) ON DELETE CASCADE,
      availability TEXT NOT NULL CHECK (availability IN ('in_stock', 'limited', 'out_of_stock')),
      carries BOOLEAN,
      created_at TIMESTAMPTZ DEFAULT now()
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS pin_checkins_pin_id_created_at_idx
    ON pin_checkins (pin_id, created_at DESC)
  `;
}

let schemaReady: Promise<void> | null = null;

/** Runs the additive migration at most once per server instance. */
export function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = ensurePinsTable().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

const UNDEFINED_TABLE = "42P01";
const UNDEFINED_COLUMN = "42703";

/** True when a query failed because the schema predates the additive columns or tables. */
export function isSchemaMissing(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === UNDEFINED_TABLE || code === UNDEFINED_COLUMN) return true;
  return error instanceof Error && /does not exist/i.test(error.message);
}

export function errorMessage(error: unknown, fallback = "Database error"): string {
  return error instanceof Error ? error.message : fallback;
}
