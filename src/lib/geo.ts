import type { LatLng } from "./types";

/** Bounding box of the City and County of San Francisco (mainland + Treasure Island). */
export const SF_BOUNDS = {
  west: -122.5149,
  south: 37.7081,
  east: -122.357,
  north: 37.8324,
} as const;

export const SF_CENTER: LatLng = { lat: 37.7749, lng: -122.4194 };

/** Visual middle of the SF land mass, used as the radar's home view. */
export const SF_HOME: LatLng = { lat: 37.7625, lng: -122.4425 };

export function isInSFBounds(lat: number, lng: number): boolean {
  return (
    lat >= SF_BOUNDS.south &&
    lat <= SF_BOUNDS.north &&
    lng >= SF_BOUNDS.west &&
    lng <= SF_BOUNDS.east
  );
}

// Web Mercator in "world units": a 256-unit square at zoom 0.

export function worldX(lng: number): number {
  return ((lng + 180) / 360) * 256;
}

export function worldY(lat: number): number {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256;
}

export function lngFromWorldX(x: number): number {
  return (x / 256) * 360 - 180;
}

export function latFromWorldY(y: number): number {
  const n = Math.PI - (2 * Math.PI * y) / 256;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}
