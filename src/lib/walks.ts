import { sfClock } from "./solar/sun";
import type { LatLng } from "./types";
import { distanceMeters, haversineDistance } from "./utils";

/**
 * How Zap estimates the miles a scout walked to buy Zyn.
 *
 * Phones can't report a walking route from a web app (no background location
 * on iOS), so a walk is measured between two moments the app does see: where
 * the trip started and the store where the scout checked in. The straight line
 * between them is multiplied by 4/π, the average ratio of walking distance on
 * a street grid to straight-line distance. Legs that are too old, too long or
 * too fast for walking count as visits with zero miles.
 */

/** Average grid detour: walking a city grid in a random direction is 4/π times the straight line. */
export const GRID_FACTOR = 4 / Math.PI;
/** A visit must be this close to the store, plus the phone's reported accuracy (capped). */
export const AT_STORE_METERS = 150;
export const MAX_ACCURACY_ALLOWANCE_METERS = 100;
/** A trip start older than this no longer counts. */
export const TRIP_WINDOW_MS = 2 * 60 * 60 * 1000;
/** Longer legs are almost always Muni, a car or a bike. */
export const MAX_WALK_MILES = 3;
/** Faster than a brisk walk. */
export const MAX_WALK_MPH = 4.5;
/** Shorter than this, the scout was already at the store. */
export const MIN_WALK_MILES = 0.03;

export type WalkStatus = "counted" | "none" | "too_fast" | "too_far" | "too_old";

export interface TripStart extends LatLng {
  /** Epoch milliseconds. */
  at: number;
}

export interface Position extends LatLng {
  /** Meters, as reported by the Geolocation API. */
  accuracy?: number | null;
}

export type VisitAssessment =
  | { atStore: false; metersAway: number }
  | { atStore: true; metersAway: number; miles: number; walk: WalkStatus };

export function atStoreRadius(accuracy: number | null | undefined): number {
  const allowance =
    typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy > 0
      ? Math.min(accuracy, MAX_ACCURACY_ALLOWANCE_METERS)
      : 0;
  return AT_STORE_METERS + allowance;
}

/** The walking estimate for one leg, from a trip start to a store. */
export function estimateWalk(
  start: TripStart | null | undefined,
  store: LatLng,
  nowMs: number
): { miles: number; walk: WalkStatus } {
  if (!start) return { miles: 0, walk: "none" };
  const startedAt = Math.min(start.at, nowMs);
  if (nowMs - startedAt > TRIP_WINDOW_MS) return { miles: 0, walk: "too_old" };
  const straight = haversineDistance(start.lat, start.lng, store.lat, store.lng);
  if (straight < MIN_WALK_MILES) return { miles: 0, walk: "none" };
  const miles = Math.round(straight * GRID_FACTOR * 100) / 100;
  if (miles > MAX_WALK_MILES) return { miles: 0, walk: "too_far" };
  const hours = (nowMs - startedAt) / 3_600_000;
  if (hours <= 0 || miles / hours > MAX_WALK_MPH) return { miles: 0, walk: "too_fast" };
  return { miles, walk: "counted" };
}

/** Whether the phone is at the store, and if so what walk to credit. */
export function assessVisit(
  store: LatLng,
  position: Position,
  start: TripStart | null | undefined,
  nowMs: number
): VisitAssessment {
  const metersAway = Math.round(distanceMeters(position.lat, position.lng, store.lat, store.lng));
  if (metersAway > atStoreRadius(position.accuracy)) return { atStore: false, metersAway };
  return { atStore: true, metersAway, ...estimateWalk(start, store, nowMs) };
}

export const WALK_STATUS_TEXT: Record<WalkStatus, string> = {
  counted: "Walk counted",
  none: "No walk: you started at the store",
  too_fast: "Not counted: faster than walking",
  too_far: "Not counted: over 3 mi",
  too_old: "Not counted: trip started over 2 h ago",
};

// ── Rollups on the San Francisco calendar ───────────────────────────────────

/** "2026-12-13" for the San Francisco date at this instant. */
export function sfDayKey(timeMs: number): string {
  const clock = sfClock(timeMs);
  return `${clock.year}-${String(clock.month).padStart(2, "0")}-${String(clock.day).padStart(2, "0")}`;
}

function shiftDay(key: string, days: number): string {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

/** Monday of the San Francisco week containing this day. */
export function weekStartKey(dayKey: string): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return shiftDay(dayKey, -((weekday + 6) % 7));
}

export interface WalkRecord {
  created_at: string;
  miles: number;
}

export interface MilesSummary {
  day: number;
  week: number;
  year: number;
  /** The last seven San Francisco days, oldest first. */
  lastSeven: Array<{ day: string; miles: number }>;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export function summarizeMiles(records: readonly WalkRecord[], nowMs: number): MilesSummary {
  const today = sfDayKey(nowMs);
  const weekStart = weekStartKey(today);
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const sevenStart = shiftDay(today, -6);
  const byDay = new Map<string, number>();
  let day = 0;
  let week = 0;
  let year = 0;
  for (const record of records) {
    const miles = Number(record.miles) || 0;
    if (miles <= 0) continue;
    const key = sfDayKey(new Date(record.created_at).getTime());
    if (key > today) continue;
    if (key === today) day += miles;
    if (key >= weekStart) week += miles;
    if (key >= yearStart) year += miles;
    if (key >= sevenStart) byDay.set(key, (byDay.get(key) ?? 0) + miles);
  }
  const lastSeven = Array.from({ length: 7 }, (_, index) => {
    const key = shiftDay(sevenStart, index);
    return { day: key, miles: round2(byDay.get(key) ?? 0) };
  });
  return { day: round2(day), week: round2(week), year: round2(year), lastSeven };
}

/** The earliest instant whose records a summary needs: this week or this year, whichever is first. */
export function summaryWindowStartKey(nowMs: number): string {
  const today = sfDayKey(nowMs);
  const weekStart = weekStartKey(today);
  const yearStart = `${today.slice(0, 4)}-01-01`;
  return weekStart < yearStart ? weekStart : yearStart;
}

export function formatMiles(miles: number): string {
  if (miles === 0) return "0";
  if (miles < 10) return miles.toFixed(2).replace(/0$/, "");
  return miles.toFixed(1);
}
