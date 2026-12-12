import type { Candidate, StoreCategory } from "@/lib/candidates";
import { SF_BOUNDS } from "@/lib/geo";

const DEFAULT_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

/** Per-mirror budget. Three mirrors fit inside the route's 30s limit. */
const ATTEMPT_TIMEOUT_MS = 9_000;

const USER_AGENT = "sf-store-finder (+https://github.com/ben-berube/sf-store-finder)";

const BBOX = `${SF_BOUNDS.south},${SF_BOUNDS.west},${SF_BOUNDS.north},${SF_BOUNDS.east}`;

/**
 * Convenience stores, tobacco shops, liquor stores and gas stations inside
 * San Francisco. `out center` gives ways and relations a single coordinate.
 */
export const OVERPASS_QUERY = `[out:json][timeout:20];
(
  nwr["shop"~"^(convenience|tobacco|alcohol)$"](${BBOX});
  nwr["amenity"="fuel"](${BBOX});
);
out center tags;`;

export function overpassEndpoints(): string[] {
  const configured = process.env.OVERPASS_API_URLS?.split(",")
    .map((url) => url.trim())
    .filter(Boolean);
  return configured && configured.length > 0 ? configured : DEFAULT_ENDPOINTS;
}

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface OverpassPayload {
  elements?: OverpassElement[];
  remark?: string;
}

function categoryOf(tags: Record<string, string>): StoreCategory | null {
  switch (tags.shop) {
    case "convenience":
      return "convenience";
    case "tobacco":
      return "tobacco";
    case "alcohol":
      return "alcohol";
  }
  return tags.amenity === "fuel" ? "fuel" : null;
}

/** Only builds an address from tags a mapper actually entered; never guesses one. */
function addressOf(tags: Record<string, string>): string | null {
  const number = tags["addr:housenumber"];
  const street = tags["addr:street"];
  if (!number || !street) return null;
  const postcode = tags["addr:postcode"];
  return `${number} ${street}, San Francisco, CA${postcode ? ` ${postcode}` : ""}`;
}

/** Converts Overpass elements to leads, skipping anything without a real name or position. */
export function normalizeOverpass(elements: OverpassElement[]): Candidate[] {
  const candidates: Candidate[] = [];
  for (const element of elements) {
    const tags = element.tags;
    if (!tags) continue;
    const category = categoryOf(tags);
    if (!category) continue;
    const name = (tags.name ?? tags.brand ?? tags.operator ?? "").trim();
    if (!name) continue;
    const lat = element.lat ?? element.center?.lat;
    const lng = element.lon ?? element.center?.lon;
    if (typeof lat !== "number" || typeof lng !== "number") continue;
    const candidate: Candidate = {
      id: `osm:${element.type}/${element.id}`,
      source: "osm",
      name,
      category,
      lat,
      lng,
      address: addressOf(tags),
    };
    if (tags.opening_hours) candidate.openingHours = tags.opening_hours;
    candidates.push(candidate);
  }
  return candidates;
}

export interface OverpassResult {
  candidates: Candidate[];
  endpoint: string;
}

/**
 * Queries Overpass, trying each mirror in turn. Throws when every mirror
 * fails, times out, or answers with an error remark instead of data.
 */
export async function fetchOverpassCandidates(): Promise<OverpassResult> {
  const failures: string[] = [];
  for (const endpoint of overpassEndpoints()) {
    const host = new URL(endpoint).host;
    try {
      const response = await fetch(`${endpoint}?data=${encodeURIComponent(OVERPASS_QUERY)}`, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = (await response.json()) as OverpassPayload;
      if (!Array.isArray(payload.elements)) throw new Error("unexpected payload");
      // Overpass reports query timeouts and overload as HTTP 200 with a remark.
      if (payload.remark && /error|timed out/i.test(payload.remark)) {
        throw new Error(payload.remark);
      }
      const candidates = normalizeOverpass(payload.elements);
      if (candidates.length === 0) throw new Error("no stores returned");
      return { candidates, endpoint: host };
    } catch (error) {
      const reason =
        error instanceof Error
          ? error.name === "TimeoutError"
            ? "timed out"
            : error.message
          : "failed";
      failures.push(`${host}: ${reason}`);
    }
  }
  throw new Error(`OpenStreetMap Overpass unavailable (${failures.join("; ")})`);
}
