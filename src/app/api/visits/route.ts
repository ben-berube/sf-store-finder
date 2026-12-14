import { NextRequest, NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { badRequest, noDatabaseResponse, notFoundResponse, serverError, unauthorizedResponse } from "@/lib/server/responses";
import { scoutFromRequest } from "@/lib/server/scouts-repo";
import { findPinLocation, insertVisit } from "@/lib/server/visits-repo";
import { isUuid, readJson } from "@/lib/validation";
import { assessVisit, sfDayKey, type Position, type TripStart } from "@/lib/walks";

export const dynamic = "force-dynamic";

function finite(value: unknown, limit: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

function parsePosition(raw: unknown): Position | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const lat = finite(value.lat, 90);
  const lng = finite(value.lng, 180);
  if (lat === null || lng === null) return null;
  const accuracy = finite(value.accuracy, 1e6);
  return { lat, lng, accuracy: accuracy !== null && accuracy >= 0 ? accuracy : null };
}

function parseTripStart(raw: unknown): TripStart | null {
  const position = parsePosition(raw);
  const at = finite((raw as { at?: unknown } | null)?.at, 1e14);
  return position && at !== null ? { lat: position.lat, lng: position.lng, at } : null;
}

/**
 * Records a visit to a Zap store. Body:
 * `{ pin_id, kind: "checkin" | "pin", position: { lat, lng, accuracy? }, trip_start?: { lat, lng, at } }`.
 * The phone must be at the store. The trip start is used to estimate the walk
 * and is not stored: only the miles and the outcome are.
 */
export async function POST(request: NextRequest) {
  const body = (await readJson(request)) as Record<string, unknown> | null;
  const pinId = typeof body?.pin_id === "string" ? body.pin_id : "";
  const kind = body?.kind === "pin" ? "pin" : body?.kind === "checkin" ? "checkin" : null;
  const position = parsePosition(body?.position);
  if (!kind) return badRequest('kind must be "checkin" or "pin"');
  if (!position) return badRequest("position with lat and lng is required");
  if (!hasDatabase()) return noDatabaseResponse();
  if (!isUuid(pinId)) return notFoundResponse();

  try {
    const scout = await scoutFromRequest(request);
    if (!scout) return unauthorizedResponse();
    const pin = await findPinLocation(pinId);
    if (!pin) return notFoundResponse();
    const now = Date.now();
    const assessment = assessVisit(pin, position, parseTripStart(body?.trip_start), now);
    if (!assessment.atStore) {
      return NextResponse.json(
        {
          error: "You need to be at the store to record a visit.",
          code: "NOT_AT_STORE",
          meters_away: assessment.metersAway,
        },
        { status: 422 }
      );
    }
    const visit = await insertVisit({
      scoutId: scout.id,
      pin,
      kind,
      miles: assessment.miles,
      walk: assessment.walk,
      sfDay: sfDayKey(now),
    });
    return NextResponse.json({ visit, meters_away: assessment.metersAway }, { status: 201 });
  } catch (error) {
    return serverError(error);
  }
}
