import type { Candidate, CandidateCategory } from "@/lib/candidates";
import { mergeCandidates } from "@/lib/candidates";
import { findNeighborhood } from "@/lib/neighborhoods";
import {
  OVERPASS_ENDPOINTS,
  OVERPASS_QUERY,
  OVERPASS_USER_AGENT,
} from "./overpass-query.mjs";

export interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
  remark?: string;
}

const PER_ENDPOINT_TIMEOUT_MS = 9_000;
const TOTAL_BUDGET_MS = 22_000;

function categoryOf(tags: Record<string, string>): CandidateCategory | null {
  switch (tags.shop) {
    case "convenience":
      return "convenience";
    case "tobacco":
      return "smoke_shop";
    case "alcohol":
      return "liquor_store";
  }
  return tags.amenity === "fuel" ? "gas_station" : null;
}

/** Street address exactly as mapped in OSM, or null. Never synthesized. */
function addressOf(tags: Record<string, string>): string | null {
  const street = tags["addr:street"]?.trim();
  if (!street) return null;
  const number = tags["addr:housenumber"]?.trim();
  return `${number ? `${number} ` : ""}${street}, San Francisco`;
}

/**
 * Turns raw Overpass elements into leads. Only facts present in OSM survive:
 * unnamed features are skipped rather than given a made-up name, and anything
 * outside San Francisco land is dropped.
 */
export function parseOverpassElements(elements: OverpassElement[]): Candidate[] {
  const candidates: Candidate[] = [];
  for (const el of elements) {
    const tags = el.tags;
    if (!tags) continue;

    const category = categoryOf(tags);
    if (!category) continue;

    const name = (tags.name ?? tags.brand)?.trim();
    if (!name) continue;

    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (typeof lat !== "number" || typeof lng !== "number") continue;

    const neighborhood = findNeighborhood(lat, lng);
    if (!neighborhood) continue;

    candidates.push({
      id: `osm:${el.type}/${el.id}`,
      source: "osm",
      sourceUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
      name,
      category,
      address: addressOf(tags),
      lat,
      lng,
      neighborhood: neighborhood.short,
    });
  }
  // A store mapped as both a node and a building outline counts once.
  return mergeCandidates(candidates);
}

function endpoints(): string[] {
  const configured = process.env.OVERPASS_API_URLS?.split(",")
    .map((u) => u.trim())
    .filter(Boolean);
  return configured?.length ? configured : OVERPASS_ENDPOINTS;
}

async function queryEndpoint(endpoint: string): Promise<OverpassElement[]> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "User-Agent": OVERPASS_USER_AGENT,
      Accept: "application/json",
    },
    body: `data=${encodeURIComponent(OVERPASS_QUERY)}`,
    signal: AbortSignal.timeout(PER_ENDPOINT_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const data = (await res.json()) as OverpassResponse;
  if (!Array.isArray(data.elements)) throw new Error("Unexpected response");
  // Overpass reports its own timeouts as a 200 with a remark and no data.
  if (data.elements.length === 0 && data.remark) throw new Error(data.remark);
  return data.elements;
}

/**
 * Fetches candidate stores from OpenStreetMap, trying each Overpass mirror in
 * turn within a fixed time budget. Throws if none answer.
 */
export async function fetchOverpassCandidates(): Promise<Candidate[]> {
  const started = Date.now();
  const errors: string[] = [];

  for (const endpoint of endpoints()) {
    if (Date.now() - started > TOTAL_BUDGET_MS - PER_ENDPOINT_TIMEOUT_MS / 2) break;
    try {
      return parseOverpassElements(await queryEndpoint(endpoint));
    } catch (error) {
      const reason =
        error instanceof Error && error.name === "TimeoutError"
          ? "timed out"
          : error instanceof Error
            ? error.message
            : "failed";
      errors.push(`${new URL(endpoint).host}: ${reason}`);
    }
  }
  throw new Error(errors.join("; ") || "No Overpass endpoint configured");
}
