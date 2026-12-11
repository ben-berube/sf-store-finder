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

const METERS_PER_MILE = 1609.344;

export function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  return haversineDistance(lat1, lng1, lat2, lng2) * METERS_PER_MILE;
}

export function formatDistance(miles: number): string {
  if (miles < 0.1) return "Nearby";
  if (miles < 1) return `${Math.round(miles * 5280)} ft`;
  return `${miles.toFixed(1)} mi`;
}

/** Rough walking time at 3 mph, for quick-run decisions. */
export function formatWalk(miles: number): string {
  const minutes = Math.max(1, Math.round((miles / 3) * 60));
  return minutes > 90 ? `${(minutes / 60).toFixed(1)} hr walk` : `${minutes} min walk`;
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

/** When stock at this pin was last confirmed. */
export function verifiedAt(pin: Pin): string {
  return pin.last_verified_at ?? pin.created_at;
}

const FRESH_WINDOW_MS = 24 * 60 * 60 * 1000;

/** A "fresh drop": someone saw it on the shelf within the last day. */
export function isFresh(pin: Pin, now: number): boolean {
  if (pin.availability !== "in_stock" && pin.availability !== "limited") return false;
  return now - new Date(verifiedAt(pin)).getTime() < FRESH_WINDOW_MS;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function makeId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  return `${prefix}-${random}`;
}
