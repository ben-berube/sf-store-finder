import { ensureSchema, isSchemaMissing, sql } from "@/lib/db";
import type { Availability, CheckIn, NewPin, Pin } from "@/lib/types";
import type { PinInput } from "@/lib/validation";

/**
 * Runs a query that needs the additive schema. If the database predates it,
 * applies the idempotent migration once and retries; if migrating is not
 * possible (e.g. a role that may not alter tables), falls back to the legacy
 * query, which touches only the original columns.
 */
async function withAdditiveSchema<T>(run: () => Promise<T>, legacy: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!isSchemaMissing(error)) throw error;
  }
  try {
    await ensureSchema();
  } catch {
    return legacy();
  }
  try {
    return await run();
  } catch (error) {
    if (!isSchemaMissing(error)) throw error;
    return legacy();
  }
}

export async function listPins(): Promise<Pin[]> {
  const { rows } = await sql`SELECT * FROM pins ORDER BY created_at DESC`;
  return rows as Pin[];
}

export async function insertPin(pin: NewPin): Promise<Pin> {
  const availability = pin.availability ?? null;
  return withAdditiveSchema(
    async () => {
      const { rows } = await sql`
        WITH inserted AS (
          INSERT INTO pins (
            name, address, lat, lng, price, availability, flavors, notes,
            carries, category, source_ref, last_verified_at
          )
          VALUES (
            ${pin.name},
            ${pin.address ?? null},
            ${pin.lat},
            ${pin.lng},
            ${pin.price ?? null},
            ${availability},
            ${pin.flavors ?? null},
            ${pin.notes ?? null},
            ${pin.carries ?? null}::boolean,
            ${pin.category ?? null},
            ${pin.source_ref ?? null},
            CASE WHEN ${availability}::text IS NULL THEN NULL ELSE now() END
          )
          RETURNING *
        ),
        logged AS (
          INSERT INTO pin_checkins (pin_id, availability, carries, created_at)
          SELECT id, availability, carries, created_at FROM inserted
          WHERE availability IS NOT NULL
          RETURNING id
        )
        SELECT * FROM inserted
      `;
      return rows[0] as Pin;
    },
    async () => {
      const { rows } = await sql`
        INSERT INTO pins (name, address, lat, lng, price, availability, flavors, notes)
        VALUES (
          ${pin.name},
          ${pin.address ?? null},
          ${pin.lat},
          ${pin.lng},
          ${pin.price ?? null},
          ${availability},
          ${pin.flavors ?? null},
          ${pin.notes ?? null}
        )
        RETURNING *
      `;
      return rows[0] as Pin;
    }
  );
}

/**
 * Full update of the original columns (as the API always did). Coordinates and
 * additive columns keep their stored value when the payload omits them. A
 * change of availability is recorded in the check-in history.
 */
export async function updatePin(id: string, pin: PinInput): Promise<Pin | null> {
  const availability = pin.availability ?? null;
  const lat = pin.lat ?? null;
  const lng = pin.lng ?? null;
  return withAdditiveSchema(
    async () => {
      const { rows } = await sql`
        WITH previous AS (
          SELECT availability FROM pins WHERE id = ${id}
        ),
        updated AS (
          UPDATE pins SET
            name = ${pin.name},
            address = ${pin.address ?? null},
            lat = COALESCE(${lat}::double precision, lat),
            lng = COALESCE(${lng}::double precision, lng),
            price = ${pin.price ?? null},
            availability = ${availability},
            flavors = ${pin.flavors ?? null},
            notes = ${pin.notes ?? null},
            carries = CASE
              WHEN ${availability}::text IN ('in_stock', 'limited') THEN TRUE
              ELSE COALESCE(${pin.carries ?? null}::boolean, carries)
            END,
            category = COALESCE(${pin.category ?? null}::text, category),
            source_ref = COALESCE(${pin.source_ref ?? null}::text, source_ref),
            last_verified_at = CASE
              WHEN ${availability}::text IS NOT NULL
                AND ${availability}::text IS DISTINCT FROM availability
              THEN now()
              ELSE last_verified_at
            END
          WHERE id = ${id}
          RETURNING *
        ),
        logged AS (
          INSERT INTO pin_checkins (pin_id, availability, carries)
          SELECT u.id, u.availability, u.carries
          FROM updated u, previous p
          WHERE u.availability IS NOT NULL
            AND u.availability IS DISTINCT FROM p.availability
          RETURNING id
        )
        SELECT * FROM updated
      `;
      return (rows[0] as Pin | undefined) ?? null;
    },
    async () => {
      const { rows } = await sql`
        UPDATE pins SET
          name = ${pin.name},
          address = ${pin.address ?? null},
          lat = COALESCE(${lat}::double precision, lat),
          lng = COALESCE(${lng}::double precision, lng),
          price = ${pin.price ?? null},
          availability = ${availability},
          flavors = ${pin.flavors ?? null},
          notes = ${pin.notes ?? null}
        WHERE id = ${id}
        RETURNING *
      `;
      return (rows[0] as Pin | undefined) ?? null;
    }
  );
}

export async function deletePin(id: string): Promise<boolean> {
  const { rows } = await sql`DELETE FROM pins WHERE id = ${id} RETURNING id`;
  return rows.length > 0;
}

export async function listCheckins(pinId: string, limit = 20): Promise<CheckIn[]> {
  return withAdditiveSchema(
    async () => {
      const { rows } = await sql`
        SELECT id, pin_id, availability, carries, created_at
        FROM pin_checkins
        WHERE pin_id = ${pinId}
        ORDER BY created_at DESC
        LIMIT ${limit}
      `;
      return rows as CheckIn[];
    },
    async () => []
  );
}

export interface CheckInResult {
  pin: Pin;
  /** `null` when the database has no check-in history table and cannot be migrated. */
  checkin: CheckIn | null;
}

/**
 * Records a stock check-in and updates the pin in one statement.
 * `carries` is only overwritten when the report says something about it.
 */
export async function addCheckin(
  pinId: string,
  availability: Availability,
  carries: boolean | null
): Promise<CheckInResult | null> {
  return withAdditiveSchema(
    async () => {
      const { rows } = await sql`
        WITH updated AS (
          UPDATE pins SET
            availability = ${availability},
            carries = COALESCE(${carries}::boolean, carries),
            last_verified_at = now()
          WHERE id = ${pinId}
          RETURNING *
        ),
        logged AS (
          INSERT INTO pin_checkins (pin_id, availability, carries)
          SELECT id, availability, ${carries}::boolean FROM updated
          RETURNING id, pin_id, availability, carries, created_at
        )
        SELECT
          (SELECT row_to_json(updated) FROM updated) AS pin,
          (SELECT row_to_json(logged) FROM logged) AS checkin
      `;
      const row = rows[0] as { pin: Pin | null; checkin: CheckIn | null } | undefined;
      return row?.pin ? { pin: row.pin, checkin: row.checkin } : null;
    },
    async () => {
      const { rows } = await sql`
        UPDATE pins SET availability = ${availability} WHERE id = ${pinId} RETURNING *
      `;
      return rows[0] ? { pin: rows[0] as Pin, checkin: null } : null;
    }
  );
}
