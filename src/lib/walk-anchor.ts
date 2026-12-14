import { readStored, writeStored } from "./storage";
import type { LatLng } from "./types";
import { TRIP_WINDOW_MS, type TripStart } from "./walks";

/**
 * Where the current trip started, kept on this device only. The server gets it
 * with a visit to estimate the walk and keeps only the resulting miles.
 *
 * A trip starts at the first location fix the app sees when no trip is open,
 * and restarts at each store visited, so a walk from one store to the next is
 * its own leg.
 */

const KEY = "zap.trip-start.v1";

function isTripStart(value: unknown): value is TripStart {
  const v = value as TripStart | null;
  return Boolean(v) && [v!.lat, v!.lng, v!.at].every((n) => typeof n === "number" && Number.isFinite(n));
}

export function currentTripStart(nowMs: number = Date.now()): TripStart | null {
  const stored = readStored<unknown>(KEY, null);
  if (!isTripStart(stored) || nowMs - stored.at > TRIP_WINDOW_MS || stored.at > nowMs) return null;
  return stored;
}

/** Opens a trip at this fix unless one is already open. */
export function noteLocation(point: LatLng, nowMs: number = Date.now()): void {
  if (currentTripStart(nowMs)) return;
  writeStored(KEY, { lat: point.lat, lng: point.lng, at: nowMs });
}

/** After a visit, the next leg starts from that store. */
export function restartTripAt(point: LatLng, nowMs: number = Date.now()): void {
  writeStored(KEY, { lat: point.lat, lng: point.lng, at: nowMs });
}
