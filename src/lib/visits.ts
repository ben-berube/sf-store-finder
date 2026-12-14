import { FLAVORS, flavorByName } from "./flavors";
import type { WalkStatus } from "./walks";

/**
 * A scout's visit to a Zap store: a check-in or a new pin made while the phone
 * was at the store. `flavors` is what the scout says they bought. It is a
 * personal log and is never written onto the store's sighting.
 */
export interface Visit {
  id: string;
  pin_id: string | null;
  store_name: string;
  store_lat: number;
  store_lng: number;
  kind: "checkin" | "pin";
  miles: number;
  walk_status: WalkStatus;
  points: number;
  flavors: string | null;
  created_at: string;
}

export const MAX_BOUGHT_FLAVORS = 4;

/** Keeps known flavor names only, deduplicated, in canonical spelling. */
export function parseBoughtFlavors(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "flavors must be a list of flavor names" };
  const names: string[] = [];
  for (const entry of raw) {
    const flavor = typeof entry === "string" ? flavorByName(entry) : undefined;
    if (!flavor) {
      return { ok: false, error: `Unknown flavor. Use one of: ${FLAVORS.map((f) => f.name).join(", ")}` };
    }
    if (!names.includes(flavor.name)) names.push(flavor.name);
  }
  if (names.length > MAX_BOUGHT_FLAVORS) {
    return { ok: false, error: `Log up to ${MAX_BOUGHT_FLAVORS} flavors per visit` };
  }
  return { ok: true, value: names.length ? names.join(", ") : null };
}
