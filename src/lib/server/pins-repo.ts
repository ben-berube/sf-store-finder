import { findNeighborhood } from "@/lib/neighborhoods";
import type { Availability, Pin, VerifyInput } from "@/lib/types";
import type { PinInput, PinUpdate } from "./pin-input";

type SqlValue = string | number | boolean | null | undefined;

/** The slice of `@vercel/postgres`'s `sql` tag this module needs. */
export type SqlTag = (
  strings: TemplateStringsArray,
  ...values: SqlValue[]
) => Promise<{ rows: unknown[] }>;

/**
 * Storage for verified sightings. Implemented by Postgres in production and
 * by an in-memory sample store when no database is configured.
 */
export interface PinsBackend {
  list(): Promise<Pin[]>;
  insert(input: PinInput): Promise<Pin>;
  update(id: string, input: PinUpdate): Promise<Pin | null>;
  remove(id: string): Promise<boolean>;
  verify(id: string, input: VerifyInput): Promise<Pin | null>;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

export function isMissingTable(error: unknown): boolean {
  return errorCode(error) === "42P01" || /relation .* does not exist/i.test(errorText(error));
}

function isMissingColumn(error: unknown): boolean {
  return errorCode(error) === "42703" || /column .* does not exist/i.test(errorText(error));
}

/**
 * Creates the `pins` table and adds the optional columns. Every statement is
 * additive and idempotent, so it is safe on a table that already has rows.
 */
export async function ensureSchema(sql: SqlTag): Promise<void> {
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
  await sql`
    ALTER TABLE pins
      ADD COLUMN IF NOT EXISTS neighborhood TEXT,
      ADD COLUMN IF NOT EXISTS strength TEXT,
      ADD COLUMN IF NOT EXISTS carries BOOLEAN,
      ADD COLUMN IF NOT EXISTS confirmations INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS last_verified_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS category TEXT,
      ADD COLUMN IF NOT EXISTS source TEXT
  `;
}

function iso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  return typeof value === "string" ? value : null;
}

function optionalText(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

/** Normalizes a database row, tolerating rows from before the added columns. */
export function rowToPin(row: unknown): Pin {
  const r = row as Record<string, unknown>;
  const lat = Number(r.lat);
  const lng = Number(r.lng);
  return {
    id: String(r.id),
    name: String(r.name),
    address: optionalText(r.address),
    lat,
    lng,
    price: optionalText(r.price),
    availability: (optionalText(r.availability) as Availability | null) ?? null,
    flavors: optionalText(r.flavors),
    notes: optionalText(r.notes),
    created_at: iso(r.created_at) ?? new Date(0).toISOString(),
    neighborhood: optionalText(r.neighborhood) ?? findNeighborhood(lat, lng)?.short ?? null,
    strength: optionalText(r.strength),
    carries: typeof r.carries === "boolean" ? r.carries : null,
    confirmations: r.confirmations == null ? null : Number(r.confirmations),
    last_verified_at: iso(r.last_verified_at),
    category: optionalText(r.category),
    source: optionalText(r.source),
  };
}

/**
 * Runs `current` against the full schema. If the table predates the optional
 * columns, tries the additive migration once and retries; if that is not
 * possible (for example no ALTER privilege) falls back to `legacy`, which only
 * touches the original columns. Existing deployments therefore keep working
 * whether or not /api/setup has been re-run.
 */
async function withSchemaFallback<T>(
  sql: SqlTag,
  current: () => Promise<T>,
  legacy: () => Promise<T>
): Promise<T> {
  try {
    return await current();
  } catch (error) {
    if (!isMissingColumn(error) && !isMissingTable(error)) throw error;
  }
  try {
    await ensureSchema(sql);
  } catch {
    return legacy();
  }
  return current();
}

const NOT_CARRIED_NOTE = "Confirmed: doesn't carry.";

/** Keeps a "doesn't carry" report readable on a schema without `carries`. */
function legacyNotes(notes: string | null, carries: boolean | null | undefined): string | null {
  if (carries !== false) return notes;
  return notes ? `${NOT_CARRIED_NOTE} ${notes}` : NOT_CARRIED_NOTE;
}

export function createPinsRepo(sql: SqlTag): PinsBackend {
  return {
    async list() {
      try {
        const { rows } = await sql`SELECT * FROM pins ORDER BY created_at DESC`;
        return rows.map(rowToPin);
      } catch (error) {
        // Same as before: no table yet simply means no sightings yet.
        if (isMissingTable(error)) return [];
        throw error;
      }
    },

    async insert(p) {
      const { rows } = await withSchemaFallback(
        sql,
        () => sql`
          INSERT INTO pins (
            name, address, lat, lng, price, availability, flavors, notes,
            neighborhood, strength, carries, confirmations, last_verified_at, category, source
          )
          VALUES (
            ${p.name}, ${p.address}, ${p.lat}, ${p.lng}, ${p.price}, ${p.availability},
            ${p.flavors}, ${p.notes},
            ${p.neighborhood}, ${p.strength}, ${p.carries}, 1, now(), ${p.category}, ${p.source}
          )
          RETURNING *
        `,
        () => sql`
          INSERT INTO pins (name, address, lat, lng, price, availability, flavors, notes)
          VALUES (
            ${p.name}, ${p.address}, ${p.lat}, ${p.lng}, ${p.price}, ${p.availability},
            ${p.flavors}, ${legacyNotes(p.notes, p.carries)}
          )
          RETURNING *
        `
      );
      return rowToPin(rows[0]);
    },

    async update(id, p) {
      const setStrength = p.strength !== undefined;
      const setCarries = p.carries !== undefined;
      const { rows } = await withSchemaFallback(
        sql,
        () => sql`
          UPDATE pins SET
            name = ${p.name},
            address = ${p.address},
            lat = COALESCE(${p.lat}, lat),
            lng = COALESCE(${p.lng}, lng),
            price = ${p.price},
            availability = ${p.availability},
            flavors = ${p.flavors},
            notes = ${p.notes},
            neighborhood = COALESCE(${p.neighborhood}, neighborhood),
            strength = CASE WHEN ${setStrength} THEN ${p.strength ?? null} ELSE strength END,
            carries = CASE WHEN ${setCarries} THEN ${p.carries ?? null} ELSE carries END,
            last_verified_at = now()
          WHERE id = ${id}
          RETURNING *
        `,
        () => sql`
          UPDATE pins SET
            name = ${p.name},
            address = ${p.address},
            lat = COALESCE(${p.lat}, lat),
            lng = COALESCE(${p.lng}, lng),
            price = ${p.price},
            availability = ${p.availability},
            flavors = ${p.flavors},
            notes = ${legacyNotes(p.notes, p.carries)}
          WHERE id = ${id}
          RETURNING *
        `
      );
      return rows.length ? rowToPin(rows[0]) : null;
    },

    async remove(id) {
      const { rows } = await sql`DELETE FROM pins WHERE id = ${id} RETURNING id`;
      return rows.length > 0;
    },

    async verify(id, v) {
      const availability = v.availability ?? null;
      const setCarries = v.carries !== undefined;
      // A store reported as not carrying it has no current price or flavors.
      const notCarried = v.carries === false;
      const { rows } = await withSchemaFallback(
        sql,
        // A changed status starts a fresh count; the same status adds a vote.
        () => sql`
          UPDATE pins SET
            confirmations = CASE
              WHEN ${availability}::text IS NOT NULL
                AND ${availability}::text IS DISTINCT FROM availability THEN 1
              WHEN ${setCarries}
                AND (${v.carries ?? null}::boolean IS FALSE) <> (carries IS FALSE) THEN 1
              ELSE COALESCE(confirmations, 0) + 1
            END,
            availability = COALESCE(${availability}, availability),
            carries = CASE WHEN ${setCarries} THEN ${v.carries ?? null} ELSE carries END,
            price = CASE WHEN ${notCarried} THEN NULL ELSE price END,
            flavors = CASE WHEN ${notCarried} THEN NULL ELSE flavors END,
            strength = CASE WHEN ${notCarried} THEN NULL ELSE strength END,
            last_verified_at = now()
          WHERE id = ${id}
          RETURNING *
        `,
        () => sql`
          UPDATE pins SET
            availability = COALESCE(${availability}, availability),
            price = CASE WHEN ${notCarried} THEN NULL ELSE price END,
            flavors = CASE WHEN ${notCarried} THEN NULL ELSE flavors END,
            notes = CASE
              WHEN ${notCarried} AND COALESCE(notes, '') NOT LIKE ${`${NOT_CARRIED_NOTE}%`}
                THEN TRIM(${NOT_CARRIED_NOTE}::text || ' ' || COALESCE(notes, ''))
              ELSE notes
            END
          WHERE id = ${id}
          RETURNING *
        `
      );
      return rows.length ? rowToPin(rows[0]) : null;
    },
  };
}
