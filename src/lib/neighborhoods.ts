import data from "@/data/sf-neighborhoods.json";
import type { LatLng } from "./types";

export interface Neighborhood {
  name: string;
  /** A point inside the polygon, suitable for a label or a fly-to target. */
  label: LatLng;
  /** Large parks that are listed as neighborhoods in the source data. */
  park: boolean;
  /** Rings as flat [lng, lat, lng, lat, …] arrays. Even-odd fill handles holes. */
  rings: Float64Array[];
  bbox: { west: number; south: number; east: number; north: number };
}

interface RawHood {
  name: string;
  label: number[];
  park?: boolean;
  rings: number[][];
}

function decode(raw: RawHood): Neighborhood {
  const bbox = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
  const rings = raw.rings.map((encoded) => {
    const ring = new Float64Array(encoded.length);
    let lng = 0;
    let lat = 0;
    for (let i = 0; i < encoded.length; i += 2) {
      lng += encoded[i];
      lat += encoded[i + 1];
      const x = lng / 1e5;
      const y = lat / 1e5;
      ring[i] = x;
      ring[i + 1] = y;
      if (x < bbox.west) bbox.west = x;
      if (x > bbox.east) bbox.east = x;
      if (y < bbox.south) bbox.south = y;
      if (y > bbox.north) bbox.north = y;
    }
    return ring;
  });
  return {
    name: raw.name,
    label: { lng: raw.label[0], lat: raw.label[1] },
    park: Boolean(raw.park),
    rings,
    bbox,
  };
}

export const NEIGHBORHOODS: Neighborhood[] = (data.hoods as RawHood[]).map(decode);

export const NEIGHBORHOODS_ATTRIBUTION: string = data.attribution;

const BY_NAME = new Map(NEIGHBORHOODS.map((hood) => [hood.name.toLowerCase(), hood]));

export function neighborhoodByName(name: string): Neighborhood | undefined {
  return BY_NAME.get(name.toLowerCase());
}

function ringContains(ring: Float64Array, lng: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i];
    const yi = ring[i + 1];
    const xj = ring[j];
    const yj = ring[j + 1];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function contains(hood: Neighborhood, lat: number, lng: number): boolean {
  const { bbox } = hood;
  if (lng < bbox.west || lng > bbox.east || lat < bbox.south || lat > bbox.north) return false;
  let inside = false;
  for (const ring of hood.rings) {
    if (ringContains(ring, lng, lat)) inside = !inside;
  }
  return inside;
}

const cache = new Map<string, string | null>();

/** Name of the neighborhood whose boundary contains the point, or `null` outside SF. */
export function neighborhoodAt(lat: number, lng: number): string | null {
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  let found: string | null = null;
  for (const hood of NEIGHBORHOODS) {
    if (contains(hood, lat, lng)) {
      found = hood.name;
      break;
    }
  }
  cache.set(key, found);
  return found;
}
