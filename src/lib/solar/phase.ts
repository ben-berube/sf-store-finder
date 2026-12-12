/**
 * Maps the sun's elevation to the theme parameter t, from 0 (Neon Fog, deep
 * night) to 1 (Sunlit, full day), and names the phases along the way.
 *
 * Dependency-free: bundled into the pre-paint boot script.
 */

/** Elevation in degrees paired with the t it produces. Linear between knots, flat outside. */
export const ELEVATION_KNOTS: ReadonlyArray<readonly [elevation: number, t: number]> = [
  [-12, 0],
  [-5, 0.25],
  [3, 0.5],
  [11, 0.75],
  [22, 1],
];

export const T_NEON = 0;
export const T_BLUE_HOUR = 0.25;
export const T_GOLDEN_HOUR = 0.5;
export const T_WARM = 0.75;
export const T_SUNLIT = 1;

/** Continuous and non-decreasing in elevation. */
export function elevationToT(elevation: number): number {
  const knots = ELEVATION_KNOTS;
  if (elevation <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++) {
    if (elevation <= knots[i][0]) {
      const from = knots[i - 1];
      const to = knots[i];
      return from[1] + ((elevation - from[0]) / (to[0] - from[0])) * (to[1] - from[1]);
    }
  }
  return knots[knots.length - 1][1];
}

/** Inverse of `elevationToT` on the sloped part of the curve. */
export function tToElevation(t: number): number {
  const knots = ELEVATION_KNOTS;
  if (t <= knots[0][1]) return knots[0][0];
  for (let i = 1; i < knots.length; i++) {
    if (t <= knots[i][1]) {
      const from = knots[i - 1];
      const to = knots[i];
      return from[0] + ((t - from[1]) / (to[1] - from[1])) * (to[0] - from[0]);
    }
  }
  return knots[knots.length - 1][0];
}

export type SolarPhase = "neon" | "blue" | "golden" | "warm" | "sunlit";

export const PHASE_ORDER: readonly SolarPhase[] = ["neon", "blue", "golden", "warm", "sunlit"];

/** Each phase owns the band of t around its anchor. */
export function phaseOf(t: number): SolarPhase {
  if (t < 0.125) return "neon";
  if (t < 0.375) return "blue";
  if (t < 0.625) return "golden";
  if (t < 0.875) return "warm";
  return "sunlit";
}

/** `rising` is true before solar noon, when the same light is the morning's. */
export function phaseLabel(phase: SolarPhase, rising: boolean): string {
  switch (phase) {
    case "neon":
      return "Neon Fog";
    case "blue":
      return rising ? "First Light" : "Blue Hour";
    case "golden":
      return "Golden Hour";
    case "warm":
      return rising ? "Morning Light" : "Warm Afternoon";
    case "sunlit":
      return "Sunlit";
    default: {
      const unreachable: never = phase;
      return unreachable;
    }
  }
}
