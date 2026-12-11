import type { LatLng } from "./types";

/** [west, south, east, north] */
export type BBox = [number, number, number, number];

/** Main San Francisco peninsula, used for the initial map view. */
export const SF_BBOX: BBox = [-122.5155, 37.7065, -122.3555, 37.8125];

export const SF_CENTER: LatLng = { lat: 37.7749, lng: -122.4194 };

/** Baked geometry is stored as delta-encoded integers on a shared grid. */
export interface GridHeader {
  origin: number[];
  scale: number;
}

/** Decodes a delta-encoded line into flat [lng, lat, lng, lat, ...]. */
export function decodeLine(encoded: number[], grid: GridHeader): Float64Array {
  const out = new Float64Array(encoded.length);
  let x = 0;
  let y = 0;
  for (let i = 0; i < encoded.length; i += 2) {
    x += encoded[i];
    y += encoded[i + 1];
    out[i] = grid.origin[0] + x / grid.scale;
    out[i + 1] = grid.origin[1] + y / grid.scale;
  }
  return out;
}

/** Ray-casting test against a flat [lng, lat, ...] ring. */
export function pointInRing(lng: number, lat: number, ring: Float64Array): boolean {
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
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

// ── Web Mercator ─────────────────────────────────────────────────────────────
// Positions are expressed in "base pixels": Web Mercator pixels at BASE_ZOOM,
// measured from a fixed anchor north-west of the city so numbers stay small.

export const BASE_ZOOM = 12;
const WORLD_PX = 256 * 2 ** BASE_ZOOM;

function mercatorX(lng: number): number {
  return ((lng + 180) / 360) * WORLD_PX;
}

function mercatorY(lat: number): number {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * WORLD_PX;
}

const ANCHOR_X = mercatorX(-122.56);
const ANCHOR_Y = mercatorY(37.86);

export function toBaseX(lng: number): number {
  return mercatorX(lng) - ANCHOR_X;
}

export function toBaseY(lat: number): number {
  return mercatorY(lat) - ANCHOR_Y;
}

export function fromBaseX(x: number): number {
  return ((x + ANCHOR_X) / WORLD_PX) * 360 - 180;
}

export function fromBaseY(y: number): number {
  const n = Math.PI * (1 - (2 * (y + ANCHOR_Y)) / WORLD_PX);
  return (Math.atan(Math.sinh(n)) * 180) / Math.PI;
}

/** Ground meters per screen pixel at a given zoom, at San Francisco's latitude. */
export function metersPerPixel(zoom: number): number {
  return (156543.03392 * Math.cos((37.77 * Math.PI) / 180)) / 2 ** zoom;
}

/**
 * Offsets a coordinate by screen pixels at a zoom level. Used to keep a
 * target centred in the part of the map that is not covered by panels.
 */
export function offsetByPixels(point: LatLng, dx: number, dy: number, zoom: number): LatLng {
  const scale = 2 ** (zoom - BASE_ZOOM);
  return {
    lng: fromBaseX(toBaseX(point.lng) + dx / scale),
    lat: fromBaseY(toBaseY(point.lat) + dy / scale),
  };
}
