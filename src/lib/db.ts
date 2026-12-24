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
  await ensureScoutTables();
}

/**
 * Scout accounts (no sign-in), contribution credits, visits, groups and the
 * Wrapped story cache. Additive and idempotent, like the rest of the schema.
 */
export async function ensureScoutTables() {
  await sql`
    CREATE TABLE IF NOT EXISTS scouts (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      handle TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TIMESTAMPTZ DEFAULT now(),
      last_seen_at TIMESTAMPTZ DEFAULT now()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS scouts_handle_lower_idx ON scouts (lower(handle))`;
  await sql`ALTER TABLE pins ADD COLUMN IF NOT EXISTS scout_id UUID REFERENCES scouts(id) ON DELETE SET NULL`;
  await sql`ALTER TABLE pin_checkins ADD COLUMN IF NOT EXISTS scout_id UUID REFERENCES scouts(id) ON DELETE SET NULL`;
  await sql`
    CREATE TABLE IF NOT EXISTS visits (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      scout_id UUID NOT NULL REFERENCES scouts(id) ON DELETE CASCADE,
      pin_id UUID REFERENCES pins(id) ON DELETE SET NULL,
      store_name TEXT NOT NULL,
      store_lat DOUBLE PRECISION NOT NULL,
      store_lng DOUBLE PRECISION NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('checkin', 'pin')),
      miles DOUBLE PRECISION NOT NULL DEFAULT 0,
      walk_status TEXT NOT NULL DEFAULT 'none',
      points INTEGER NOT NULL DEFAULT 0,
      flavors TEXT,
      sf_day DATE NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS visits_scout_created_idx ON visits (scout_id, created_at DESC)`;
  // At most one point-earning visit per scout, store and San Francisco day, even under double taps.
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS visits_points_once_idx
    ON visits (scout_id, pin_id, sf_day) WHERE points > 0
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS zyn_groups (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      created_by UUID REFERENCES scouts(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT now()
    )
  `;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS zyn_groups_name_lower_idx ON zyn_groups (lower(name))`;
  await sql`
    CREATE TABLE IF NOT EXISTS group_members (
      group_id UUID NOT NULL REFERENCES zyn_groups(id) ON DELETE CASCADE,
      scout_id UUID NOT NULL REFERENCES scouts(id) ON DELETE CASCADE,
      joined_at TIMESTAMPTZ DEFAULT now(),
      PRIMARY KEY (group_id, scout_id)
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS group_members_scout_idx ON group_members (scout_id)`;
  await sql`
    CREATE TABLE IF NOT EXISTS wrapped_stories (
      scout_id UUID NOT NULL REFERENCES scouts(id) ON DELETE CASCADE,
      year INTEGER NOT NULL,
      month INTEGER NOT NULL,
      visit_id UUID,
      story TEXT NOT NULL,
      source TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now(),
      PRIMARY KEY (scout_id, year, month)
    )
  `;
}

let scoutSchemaReady: Promise<void> | null = null;

/**
 * Runs a query that needs the scout tables, creating them once if they are
 * missing. Unlike the pins fallback there is no legacy path: without these
 * tables the feature is unavailable and the error surfaces.
 */
export async function withScoutSchema<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!isSchemaMissing(error)) throw error;
  }
  scoutSchemaReady ??= ensurePinsTable().finally(() => {
    scoutSchemaReady = null;
  });
  await scoutSchemaReady;
  return run();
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
