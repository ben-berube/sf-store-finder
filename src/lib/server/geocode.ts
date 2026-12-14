import { SF_BOUNDS, isInSFBounds } from "@/lib/geo";
import { neighborhoodAt } from "@/lib/neighborhoods";
import type { GeocodeResult } from "@/lib/types";

/**
 * Address lookup for deployments without a Google Maps key.
 *
 * Nominatim's usage policy allows at most one request per second and forbids
 * autocomplete, so lookups only happen on an explicit search, are cached, and
 * are spaced out here on the server.
 */

const ENDPOINT = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "sf-store-finder (+https://github.com/ben-berube/sf-store-finder)";
const MIN_INTERVAL_MS = 1_100;
const CACHE_LIMIT = 300;
const TIMEOUT_MS = 7_000;

export const GEOCODE_MIN_QUERY = 3;
export const GEOCODE_MAX_QUERY = 120;

export interface NominatimItem {
  lat: string;
  lon: string;
  display_name: string;
}

export function geocodeUrl(query: string): URL {
  const url = new URL(ENDPOINT);
  url.search = new URLSearchParams({
    q: `${query}, San Francisco, CA`,
    format: "jsonv2",
    limit: "5",
    countrycodes: "us",
    viewbox: `${SF_BOUNDS.west},${SF_BOUNDS.north},${SF_BOUNDS.east},${SF_BOUNDS.south}`,
    bounded: "1",
  }).toString();
  return url;
}

function shortLabel(displayName: string): string {
  const parts = displayName.split(", ");
  const city = parts.indexOf("San Francisco");
  return (city > 0 ? parts.slice(0, city) : parts.slice(0, 3)).join(", ");
}

/** Keeps only results that land inside San Francisco. */
export function normalizeNominatim(items: NominatimItem[]): GeocodeResult[] {
  const results: GeocodeResult[] = [];
  for (const item of items) {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isInSFBounds(lat, lng)) continue;
    if (typeof item.display_name !== "string" || item.display_name.length === 0) continue;
    results.push({
      label: shortLabel(item.display_name),
      lat,
      lng,
      neighborhood: neighborhoodAt(lat, lng),
    });
  }
  return results;
}

const shared = globalThis as typeof globalThis & {
  __zapGeocode?: { cache: Map<string, GeocodeResult[]>; queue: Promise<void>; last: number };
};
const state = (shared.__zapGeocode ??= { cache: new Map(), queue: Promise.resolve(), last: 0 });

async function lookup(query: string): Promise<GeocodeResult[]> {
  const response = await fetch(geocodeUrl(query), {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Nominatim answered HTTP ${response.status}`);
  return normalizeNominatim((await response.json()) as NominatimItem[]);
}

/** Runs lookups one at a time, at least MIN_INTERVAL_MS apart. */
function throttled(query: string): Promise<GeocodeResult[]> {
  const run = state.queue.then(async () => {
    const wait = state.last + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    state.last = Date.now();
    return lookup(query);
  });
  state.queue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

/** Cleans up a query, or returns null when it is too short to look up. */
export function parseGeocodeQuery(raw: string | null): string | null {
  const query = (raw ?? "").trim().replace(/\s+/g, " ").slice(0, GEOCODE_MAX_QUERY);
  return query.length >= GEOCODE_MIN_QUERY ? query : null;
}

export async function geocode(query: string): Promise<GeocodeResult[]> {
  const key = query.toLowerCase();
  const cached = state.cache.get(key);
  if (cached) return cached;

  const results = await throttled(query);
  if (state.cache.size >= CACHE_LIMIT) {
    const oldest = state.cache.keys().next().value;
    if (oldest !== undefined) state.cache.delete(oldest);
  }
  state.cache.set(key, results);
  return results;
}
