import type { Pin } from "./types";

export function haversineDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 3959; // Earth radius in miles
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function toRad(deg: number): number {
  return deg * (Math.PI / 180);
}

export function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  return haversineDistance(lat1, lng1, lat2, lng2) * 1609.344;
}

export function formatDistance(miles: number): string {
  if (miles < 0.1) return "Nearby";
  if (miles < 1) return `${Math.round(miles * 5280)} ft`;
  return `${miles.toFixed(1)} mi`;
}

export function timeAgo(dateStr: string, now: number = Date.now()): string {
  const then = new Date(dateStr).getTime();
  const diff = now - then;

  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

export function isNew(dateStr: string, now: number = Date.now()): boolean {
  return now - new Date(dateStr).getTime() < 86400000;
}

export function parsePrice(price: string | null): number | null {
  if (!price) return null;
  const match = price.match(/[\d.]+/);
  return match ? parseFloat(match[0]) : null;
}

/** When the sighting was last confirmed by anyone (falls back to creation). */
export function lastVerifiedAt(pin: Pick<Pin, "created_at" | "last_verified_at">): string {
  return pin.last_verified_at ?? pin.created_at;
}

export type Freshness = "fresh" | "recent" | "aging" | "stale";

/** Buckets a sighting's age so stale reports can be visibly discounted. */
export function freshnessOf(dateStr: string, now: number = Date.now()): Freshness {
  const hours = (now - new Date(dateStr).getTime()) / 3600000;
  if (hours < 24) return "fresh";
  if (hours < 24 * 3) return "recent";
  if (hours < 24 * 10) return "aging";
  return "stale";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
