/**
 * Turns "what should the sky look like" into a t and a sun direction, for
 * each of the ways the user can ask: live, locked to day, locked to night,
 * or scrubbed to a time of day.
 *
 * Dependency-free: bundled into the pre-paint boot script.
 */

import { elevationToT, T_NEON, T_SUNLIT } from "./phase";
import { sfTimeOnSameDay, sunDay, sunPosition, type SunDay } from "./sun";
import type { SunVector } from "./theme";

export type SolarMode = "auto" | "sunlit" | "neon";

export const SOLAR_MODES: readonly SolarMode[] = ["auto", "sunlit", "neon"];

/** localStorage key. The value is JSON, like every other stored preference. */
export const SOLAR_MODE_KEY = "zap.solar-mode";

/** Reads a stored mode, falling back to live for anything unexpected. */
export function parseSolarMode(raw: string | null | undefined): SolarMode {
  if (raw === '"sunlit"') return "sunlit";
  if (raw === '"neon"') return "neon";
  return "auto";
}

export interface SolarMoment {
  /** The instant being depicted: now, a scrubbed time, or the day's noon or midnight for a lock. */
  timeMs: number;
  t: number;
  /** Degrees, at the depicted instant. */
  elevation: number;
  azimuth: number;
  /** Before solar noon. */
  rising: boolean;
  sun: SunVector;
}

const RAD = Math.PI / 180;

/** Direction of the sun on a north-up map, shortened as it climbs overhead. */
export function sunVector(azimuth: number, elevation: number): SunVector {
  const reach = Math.cos(Math.max(0, elevation) * RAD);
  return { x: Math.sin(azimuth * RAD) * reach, y: -Math.cos(azimuth * RAD) * reach };
}

function depict(timeMs: number, lockedT: number | null): SolarMoment {
  const position = sunPosition(timeMs);
  return {
    timeMs,
    t: lockedT === null ? elevationToT(position.elevation) : lockedT,
    elevation: position.elevation,
    azimuth: position.azimuth,
    rising: position.hourAngle < 0,
    sun: sunVector(position.azimuth, position.elevation),
  };
}

/**
 * `scrubMinutes`, when set, previews that time of day in San Francisco today
 * and overrides the mode. `day` avoids recomputing the day's events.
 */
export function solarMoment(
  mode: SolarMode,
  nowMs: number,
  scrubMinutes: number | null = null,
  day?: SunDay
): SolarMoment {
  if (scrubMinutes !== null) return depict(sfTimeOnSameDay(nowMs, scrubMinutes), null);
  switch (mode) {
    case "auto":
      return depict(nowMs, null);
    case "sunlit":
      return depict((day ?? sunDay(nowMs)).solarNoon, T_SUNLIT);
    case "neon":
      return depict((day ?? sunDay(nowMs)).solarMidnight, T_NEON);
    default: {
      const unreachable: never = mode;
      return unreachable;
    }
  }
}
