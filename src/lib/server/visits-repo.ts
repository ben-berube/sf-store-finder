import { sql, withScoutSchema } from "@/lib/db";
import {
  FIRST_VISIT_BONUS,
  NEW_PIN_BONUS,
  NEW_PIN_WINDOW_MINUTES,
  VISIT_POINTS,
} from "@/lib/groups";
import type { Visit } from "@/lib/visits";
import { summarizeMiles, summaryWindowStartKey, type MilesSummary, type WalkStatus } from "@/lib/walks";
import { isUniqueViolation } from "./scouts-repo";

export interface PinLocation {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export async function findPinLocation(id: string): Promise<PinLocation | null> {
  const { rows } = await sql`SELECT id, name, lat, lng FROM pins WHERE id = ${id}`;
  return (rows[0] as PinLocation | undefined) ?? null;
}

/**
 * Records a visit and awards its points in one statement: the base points
 * unless this store already earned points today, the first-visit bonus, and the
 * new-pin bonus when the scout dropped this pin minutes ago.
 */
export async function insertVisit(input: {
  scoutId: string;
  pin: PinLocation;
  kind: "checkin" | "pin";
  miles: number;
  walk: WalkStatus;
  sfDay: string;
}): Promise<Visit> {
  return withScoutSchema(async () => {
    const attempt = async (allowPoints: boolean) => {
      const { rows } = await sql`
        WITH prior AS (
          SELECT
            EXISTS (
              SELECT 1 FROM visits
              WHERE scout_id = ${input.scoutId} AND pin_id = ${input.pin.id}
                AND sf_day = ${input.sfDay}::date AND points > 0
            ) AS today,
            EXISTS (
              SELECT 1 FROM visits WHERE scout_id = ${input.scoutId} AND pin_id = ${input.pin.id}
            ) AS ever,
            EXISTS (
              SELECT 1 FROM pins
              WHERE id = ${input.pin.id} AND scout_id = ${input.scoutId}
                AND created_at > now() - make_interval(mins => ${NEW_PIN_WINDOW_MINUTES})
            ) AS own_new_pin
        )
        INSERT INTO visits (
          scout_id, pin_id, store_name, store_lat, store_lng, kind, miles, walk_status, points, sf_day
        )
        SELECT
          ${input.scoutId}, ${input.pin.id}, ${input.pin.name}, ${input.pin.lat}, ${input.pin.lng},
          ${input.kind}, ${input.miles}, ${input.walk},
          CASE
            WHEN NOT ${allowPoints}::boolean OR prior.today THEN 0
            ELSE ${VISIT_POINTS}
              + CASE WHEN prior.ever THEN 0 ELSE ${FIRST_VISIT_BONUS} END
              + CASE WHEN ${input.kind} = 'pin' AND prior.own_new_pin THEN ${NEW_PIN_BONUS} ELSE 0 END
          END,
          ${input.sfDay}::date
        FROM prior
        RETURNING id, pin_id, store_name, store_lat, store_lng, kind, miles, walk_status, points, flavors, created_at
      `;
      return normalizeVisit(rows[0] as Visit);
    };
    try {
      return await attempt(true);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return attempt(false);
    }
  });
}

export async function setVisitFlavors(
  scoutId: string,
  visitId: string,
  flavors: string | null
): Promise<Visit | null> {
  return withScoutSchema(async () => {
    const { rows } = await sql`
      UPDATE visits SET flavors = ${flavors}
      WHERE id = ${visitId} AND scout_id = ${scoutId}
      RETURNING id, pin_id, store_name, store_lat, store_lng, kind, miles, walk_status, points, flavors, created_at
    `;
    return rows[0] ? normalizeVisit(rows[0] as Visit) : null;
  });
}

export interface ScoutStats {
  points: number;
  visits: number;
  stores: number;
  miles: MilesSummary;
  recent: Visit[];
}

export async function scoutStats(scoutId: string, nowMs: number): Promise<ScoutStats> {
  return withScoutSchema(async () => {
    const since = summaryWindowStartKey(nowMs);
    const [totals, windowRows, recent] = await Promise.all([
      sql`
        SELECT COALESCE(SUM(points), 0)::int AS points, COUNT(*)::int AS visits,
          COUNT(DISTINCT pin_id)::int AS stores
        FROM visits WHERE scout_id = ${scoutId}
      `,
      sql`
        SELECT created_at, miles FROM visits
        WHERE scout_id = ${scoutId} AND sf_day >= ${since}::date - 1 AND miles > 0
      `,
      sql`
        SELECT id, pin_id, store_name, store_lat, store_lng, kind, miles, walk_status, points, flavors, created_at
        FROM visits WHERE scout_id = ${scoutId}
        ORDER BY created_at DESC LIMIT 12
      `,
    ]);
    const row = totals.rows[0] as { points: number; visits: number; stores: number };
    return {
      points: Number(row.points),
      visits: Number(row.visits),
      stores: Number(row.stores),
      miles: summarizeMiles(windowRows.rows as Array<{ created_at: string; miles: number }>, nowMs),
      recent: (recent.rows as Visit[]).map(normalizeVisit),
    };
  });
}

/** All of a scout's visits between two instants, oldest first. */
export async function visitsBetween(scoutId: string, fromMs: number, toMs: number): Promise<Visit[]> {
  return withScoutSchema(async () => {
    const { rows } = await sql`
      SELECT id, pin_id, store_name, store_lat, store_lng, kind, miles, walk_status, points, flavors, created_at
      FROM visits
      WHERE scout_id = ${scoutId}
        AND created_at >= ${new Date(fromMs).toISOString()}::timestamptz
        AND created_at < ${new Date(toMs).toISOString()}::timestamptz
      ORDER BY created_at ASC
    `;
    return (rows as Visit[]).map(normalizeVisit);
  });
}

export function normalizeVisit(visit: Visit): Visit {
  return {
    ...visit,
    miles: Number(visit.miles),
    points: Number(visit.points),
    created_at: new Date(visit.created_at).toISOString(),
  };
}
