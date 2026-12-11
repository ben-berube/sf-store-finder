import data from "@/data/sf-neighborhoods.json";
import { decodeLine, pointInRing, type BBox } from "./geo";
import type { LatLng } from "./types";

interface RawHood {
  id: string;
  name: string;
  short: string;
  center: number[];
  bbox: number[];
  rings: number[][];
  green?: number;
  district?: number;
}

export interface Neighborhood {
  id: string;
  /** Official name, e.g. "South of Market". */
  name: string;
  /** What locals call it, e.g. "SoMa". */
  short: string;
  center: LatLng;
  bbox: BBox;
  /** Outer rings as flat [lng, lat, ...] arrays. */
  rings: Float64Array[];
  /** Park-like planning areas (Golden Gate Park, the Presidio). */
  green: boolean;
  /**
   * Sub-neighborhood layered over the planning areas (Hayes Valley, Polk
   * Gulch, ...), bounded by named street intersections.
   */
  district: boolean;
}

const grid = { origin: data.origin, scale: data.scale };

export const NEIGHBORHOODS: Neighborhood[] = (data.hoods as RawHood[]).map((h) => ({
  id: h.id,
  name: h.name,
  short: h.short,
  center: { lng: h.center[0], lat: h.center[1] },
  bbox: [h.bbox[0], h.bbox[1], h.bbox[2], h.bbox[3]],
  rings: h.rings.map((r) => decodeLine(r, grid)),
  green: h.green === 1,
  district: h.district === 1,
}));

const DISTRICTS = NEIGHBORHOODS.filter((h) => h.district);
const AREAS = NEIGHBORHOODS.filter((h) => !h.district);
const BY_ID = new Map(NEIGHBORHOODS.map((h) => [h.id, h]));
const BY_NAME = new Map<string, Neighborhood>();
for (const h of NEIGHBORHOODS) {
  BY_NAME.set(h.name.toLowerCase(), h);
  BY_NAME.set(h.short.toLowerCase(), h);
}

/** True when the coordinate falls inside the neighborhood's outline. */
export function contains(hood: Neighborhood, lat: number, lng: number): boolean {
  const [w, s, e, n] = hood.bbox;
  if (lng < w || lng > e || lat < s || lat > n) return false;
  return hood.rings.some((ring) => pointInRing(lng, lat, ring));
}

/** True when the point is on San Francisco land (inside any planning area). */
export function isInSanFrancisco(lat: number, lng: number): boolean {
  return AREAS.some((h) => contains(h, lat, lng));
}

/**
 * Neighborhood for a coordinate, or `null` outside San Francisco. Districts
 * win over the broader planning area that contains them.
 */
export function findNeighborhood(lat: number, lng: number): Neighborhood | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const area = AREAS.find((h) => contains(h, lat, lng));
  if (!area) return null;
  return DISTRICTS.find((h) => contains(h, lat, lng)) ?? area;
}

export function neighborhoodById(id: string | null | undefined): Neighborhood | null {
  return id ? (BY_ID.get(id) ?? null) : null;
}

/** Resolves a stored neighborhood label back to its definition. */
export function neighborhoodByName(name: string | null | undefined): Neighborhood | null {
  return name ? (BY_NAME.get(name.toLowerCase()) ?? null) : null;
}

/** Display label for a coordinate, preferring the local short name. */
export function neighborhoodLabel(lat: number, lng: number): string | null {
  return findNeighborhood(lat, lng)?.short ?? null;
}

/** The neighborhoods most people search for, in the order pills are shown. */
export const FEATURED_NEIGHBORHOODS: Neighborhood[] = [
  "Mission",
  "Marina",
  "North Beach",
  "Hayes Valley",
  "SoMa",
  "Castro",
  "Haight",
  "Outer Sunset",
  "FiDi",
  "Pacific Heights",
  "Polk Gulch",
  "Tenderloin",
  "Nob Hill",
  "Chinatown",
  "Inner Sunset",
  "Inner Richmond",
  "Noe Valley",
  "Dogpatch",
].flatMap((short) => BY_NAME.get(short.toLowerCase()) ?? []);
