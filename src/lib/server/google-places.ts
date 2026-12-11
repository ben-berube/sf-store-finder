import type { Candidate, StoreCategory } from "@/lib/candidates";
import { isInSFBounds } from "@/lib/geo";

/**
 * Optional second source of leads: Google Places Nearby Search (New).
 *
 * Only used when the Google map is in use (Google's terms require Places
 * content to be shown on a Google map), and it can be switched off with
 * `GOOGLE_PLACES_DISCOVERY=off`. Each refresh costs one request per grid cell
 * and results are cached for a day.
 */

const ENDPOINT = "https://places.googleapis.com/v1/places:searchNearby";
const TIMEOUT_MS = 8_000;
const CELL_RADIUS_METERS = 2_000;

const GRID_LATS = [37.72, 37.745, 37.77, 37.795];
const GRID_LNGS = [-122.49, -122.455, -122.42, -122.39];

const TYPE_TO_CATEGORY: Record<string, StoreCategory> = {
  convenience_store: "convenience",
  liquor_store: "alcohol",
  gas_station: "fuel",
};

const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.primaryType",
  "places.types",
  "places.businessStatus",
].join(",");

export function googlePlacesKey(): string | null {
  if (process.env.GOOGLE_PLACES_DISCOVERY === "off") return null;
  // Without the browser key the Google map is not shown, so Places results must not be either.
  if (!process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY) return null;
  return process.env.GOOGLE_PLACES_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
}

interface GooglePlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  primaryType?: string;
  types?: string[];
  businessStatus?: string;
}

function categoryOf(place: GooglePlace): StoreCategory | null {
  for (const type of [place.primaryType, ...(place.types ?? [])]) {
    if (type && TYPE_TO_CATEGORY[type]) return TYPE_TO_CATEGORY[type];
  }
  return null;
}

export function normalizeGooglePlaces(places: GooglePlace[]): Candidate[] {
  const candidates: Candidate[] = [];
  for (const place of places) {
    if (place.businessStatus && place.businessStatus !== "OPERATIONAL") continue;
    const name = place.displayName?.text?.trim();
    const lat = place.location?.latitude;
    const lng = place.location?.longitude;
    const category = categoryOf(place);
    if (!place.id || !name || !category) continue;
    if (typeof lat !== "number" || typeof lng !== "number" || !isInSFBounds(lat, lng)) continue;
    candidates.push({
      id: `google:${place.id}`,
      source: "google",
      name,
      category,
      lat,
      lng,
      address: place.formattedAddress ?? null,
    });
  }
  return candidates;
}

async function searchCell(key: string, lat: number, lng: number): Promise<GooglePlace[]> {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": FIELD_MASK,
    },
    body: JSON.stringify({
      includedTypes: Object.keys(TYPE_TO_CATEGORY),
      maxResultCount: 20,
      rankPreference: "DISTANCE",
      locationRestriction: {
        circle: { center: { latitude: lat, longitude: lng }, radius: CELL_RADIUS_METERS },
      },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { status?: string; message?: string };
    } | null;
    throw new Error(body?.error?.status ?? `HTTP ${response.status}`);
  }
  const payload = (await response.json()) as { places?: GooglePlace[] };
  return payload.places ?? [];
}

/**
 * Sweeps a grid of circles over the city. Throws if the key is rejected (the
 * first cell fails); later cell failures only reduce coverage.
 */
export async function fetchGoogleCandidates(key: string): Promise<Candidate[]> {
  const cells = GRID_LATS.flatMap((lat) => GRID_LNGS.map((lng) => ({ lat, lng })));
  const [first, ...rest] = cells;
  const places = await searchCell(key, first.lat, first.lng);
  const settled = await Promise.allSettled(rest.map((cell) => searchCell(key, cell.lat, cell.lng)));
  for (const result of settled) {
    if (result.status === "fulfilled") places.push(...result.value);
  }
  const unique = new Map<string, Candidate>();
  for (const candidate of normalizeGooglePlaces(places)) unique.set(candidate.id, candidate);
  return [...unique.values()];
}
