import type { Candidate, CandidateCategory } from "@/lib/candidates";
import { SF_BBOX } from "@/lib/geo";
import { findNeighborhood } from "@/lib/neighborhoods";

// Optional second source of leads: Google Places Nearby Search (New).
//
// Off unless a dedicated server key is configured, because each refresh makes
// billable requests and browser keys are usually referrer-restricted (they
// fail from a server). Results are also only merged when the Google map is
// what renders them, as the Places terms require.

const SEARCH_URL = "https://places.googleapis.com/v1/places:searchNearby";
const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.primaryType",
  "places.types",
  "places.businessStatus",
  "places.googleMapsUri",
].join(",");

const INCLUDED_TYPES = ["convenience_store", "gas_station", "liquor_store"];
const GRID_STEP_DEG = { lat: 0.0225, lng: 0.0285 }; // about 2.5 km
const RADIUS_METERS = 1800;
const REQUEST_TIMEOUT_MS = 8_000;
const CONCURRENCY = 4;

interface Place {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  primaryType?: string;
  types?: string[];
  businessStatus?: string;
  googleMapsUri?: string;
}

function serverKey(): string | undefined {
  return process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_SERVER_KEY || undefined;
}

export function googlePlacesEnabled(): boolean {
  return Boolean(serverKey() && process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);
}

function categoryOf(place: Place): CandidateCategory | null {
  const types = [place.primaryType, ...(place.types ?? [])];
  if (types.includes("gas_station") && place.primaryType !== "convenience_store") {
    return "gas_station";
  }
  if (types.includes("liquor_store") && place.primaryType !== "convenience_store") {
    return "liquor_store";
  }
  return types.includes("convenience_store") ? "convenience" : null;
}

/** Search centres on a grid, keeping only those on San Francisco land. */
function searchCenters(): Array<{ lat: number; lng: number }> {
  const [west, south, east, north] = SF_BBOX;
  const centers: Array<{ lat: number; lng: number }> = [];
  for (let lat = south + GRID_STEP_DEG.lat / 2; lat < north; lat += GRID_STEP_DEG.lat) {
    for (let lng = west + GRID_STEP_DEG.lng / 2; lng < east; lng += GRID_STEP_DEG.lng) {
      if (findNeighborhood(lat, lng)) centers.push({ lat, lng });
    }
  }
  return centers;
}

async function searchNearby(key: string, center: { lat: number; lng: number }): Promise<Place[]> {
  const res = await fetch(SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": FIELD_MASK,
    },
    body: JSON.stringify({
      includedTypes: INCLUDED_TYPES,
      maxResultCount: 20,
      rankPreference: "DISTANCE",
      locationRestriction: {
        circle: {
          center: { latitude: center.lat, longitude: center.lng },
          radius: RADIUS_METERS,
        },
      },
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Google Places HTTP ${res.status}`);
  const data = (await res.json()) as { places?: Place[] };
  return data.places ?? [];
}

export async function fetchGoogleCandidates(): Promise<Candidate[]> {
  const key = serverKey();
  if (!key) throw new Error("No Google Places server key configured");

  const centers = searchCenters();
  const byId = new Map<string, Candidate>();
  let failures = 0;

  for (let i = 0; i < centers.length; i += CONCURRENCY) {
    const batch = centers.slice(i, i + CONCURRENCY);
    const settled = await Promise.allSettled(batch.map((c) => searchNearby(key, c)));
    for (const result of settled) {
      if (result.status === "rejected") {
        failures++;
        continue;
      }
      for (const place of result.value) {
        const name = place.displayName?.text?.trim();
        const lat = place.location?.latitude;
        const lng = place.location?.longitude;
        if (!place.id || !name || typeof lat !== "number" || typeof lng !== "number") continue;
        if (place.businessStatus && place.businessStatus !== "OPERATIONAL") continue;

        const category = categoryOf(place);
        const neighborhood = findNeighborhood(lat, lng);
        if (!category || !neighborhood) continue;

        byId.set(place.id, {
          id: `google:${place.id}`,
          source: "google",
          sourceUrl:
            place.googleMapsUri ?? `https://www.google.com/maps/place/?q=place_id:${place.id}`,
          name,
          category,
          address: place.formattedAddress ?? null,
          lat,
          lng,
          neighborhood: neighborhood.short,
        });
      }
    }
  }

  if (failures === centers.length) throw new Error("Google Places did not respond");
  return [...byId.values()];
}
