/**
 * Where the sun is over San Francisco.
 *
 * Position follows the NOAA Solar Calculator (Meeus' low-precision formulas),
 * which is good to a few hundredths of a degree for this century. Wall-clock
 * helpers resolve America/Los_Angeles through Intl, so daylight saving time
 * needs no table of its own.
 *
 * Dependency-free: bundled into the pre-paint boot script.
 */

export const SF_LATITUDE = 37.7749;
export const SF_LONGITUDE = -122.4194;
export const SF_TIME_ZONE = "America/Los_Angeles";

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

/** Geometric elevation of the sun's center when its upper limb touches the horizon. */
export const SUNRISE_ELEVATION = -0.833;

export interface SunPosition {
  /** Degrees above the horizon, corrected for atmospheric refraction. */
  elevation: number;
  /** Degrees above the horizon with no refraction. Sunrise and sunset are defined on this. */
  geometric: number;
  /** Compass bearing in degrees clockwise from north. */
  azimuth: number;
  /** Degrees west of the local meridian: negative before solar noon. */
  hourAngle: number;
}

function refraction(elevation: number): number {
  if (elevation > 85) return 0;
  const tangent = Math.tan(elevation * RAD);
  let arcSeconds: number;
  if (elevation > 5) {
    arcSeconds = 58.1 / tangent - 0.07 / Math.pow(tangent, 3) + 0.000086 / Math.pow(tangent, 5);
  } else if (elevation > -0.575) {
    arcSeconds =
      1735 + elevation * (-518.2 + elevation * (103.4 + elevation * (-12.79 + elevation * 0.711)));
  } else {
    arcSeconds = -20.772 / tangent;
  }
  return arcSeconds / 3600;
}

export function sunPosition(
  timeMs: number,
  latitude: number = SF_LATITUDE,
  longitude: number = SF_LONGITUDE
): SunPosition {
  const julianDay = timeMs / DAY_MS + 2440587.5;
  const century = (julianDay - 2451545) / 36525;

  const meanLongitude = (280.46646 + century * (36000.76983 + century * 0.0003032)) % 360;
  const meanAnomaly = 357.52911 + century * (35999.05029 - 0.0001537 * century);
  const eccentricity = 0.016708634 - century * (0.000042037 + 0.0000001267 * century);
  const anomaly = meanAnomaly * RAD;
  const center =
    Math.sin(anomaly) * (1.914602 - century * (0.004817 + 0.000014 * century)) +
    Math.sin(2 * anomaly) * (0.019993 - 0.000101 * century) +
    Math.sin(3 * anomaly) * 0.000289;
  const omega = (125.04 - 1934.136 * century) * RAD;
  const apparentLongitude = (meanLongitude + center - 0.00569 - 0.00478 * Math.sin(omega)) * RAD;
  const meanObliquity =
    23 + (26 + (21.448 - century * (46.815 + century * (0.00059 - century * 0.001813))) / 60) / 60;
  const obliquity = (meanObliquity + 0.00256 * Math.cos(omega)) * RAD;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(apparentLongitude));

  const y = Math.pow(Math.tan(obliquity / 2), 2);
  const l0 = meanLongitude * RAD;
  const equationOfTime =
    (4 / RAD) *
    (y * Math.sin(2 * l0) -
      2 * eccentricity * Math.sin(anomaly) +
      4 * eccentricity * y * Math.sin(anomaly) * Math.cos(2 * l0) -
      0.5 * y * y * Math.sin(4 * l0) -
      1.25 * eccentricity * eccentricity * Math.sin(2 * anomaly));

  const utcMinutes = (((timeMs % DAY_MS) + DAY_MS) % DAY_MS) / MINUTE_MS;
  const solarMinutes = (((utcMinutes + equationOfTime + 4 * longitude) % 1440) + 1440) % 1440;
  const hourAngle = solarMinutes / 4 - 180;

  const lat = latitude * RAD;
  const cosZenith =
    Math.sin(lat) * Math.sin(declination) +
    Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle * RAD);
  const zenith = Math.acos(Math.min(1, Math.max(-1, cosZenith)));
  const geometric = 90 - zenith / RAD;

  const sinZenith = Math.sin(zenith);
  let azimuth = hourAngle > 0 ? 180 : 0;
  if (Math.abs(sinZenith) > 1e-9) {
    const cosAzimuth = (Math.sin(lat) * Math.cos(zenith) - Math.sin(declination)) / (Math.cos(lat) * sinZenith);
    const angle = Math.acos(Math.min(1, Math.max(-1, cosAzimuth))) / RAD;
    azimuth = hourAngle > 0 ? (angle + 180) % 360 : (540 - angle) % 360;
  }

  return { elevation: geometric + refraction(geometric), geometric, azimuth, hourAngle };
}

// ── San Francisco wall clock ────────────────────────────────────────────────

export interface SfClock {
  year: number;
  /** 1 to 12. */
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** Minutes since local midnight, fractional. */
  minutes: number;
}

let clockFormat: Intl.DateTimeFormat | null = null;

function clockParts(timeMs: number): SfClock {
  if (!clockFormat) {
    clockFormat = new Intl.DateTimeFormat("en-US", {
      timeZone: SF_TIME_ZONE,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
  }
  const found: Record<string, number> = {};
  for (const part of clockFormat.formatToParts(new Date(timeMs))) {
    if (part.type !== "literal") found[part.type] = Number(part.value);
  }
  const hour = found.hour % 24;
  return {
    year: found.year,
    month: found.month,
    day: found.day,
    hour,
    minute: found.minute,
    second: found.second,
    minutes: hour * 60 + found.minute + found.second / 60,
  };
}

/** The date and time a clock on a San Francisco wall shows at this instant. */
export function sfClock(timeMs: number): SfClock {
  return clockParts(timeMs);
}

/** Milliseconds that San Francisco is ahead of UTC at this instant (negative). */
function sfOffsetMs(timeMs: number): number {
  const clock = clockParts(timeMs);
  const asUtc = Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute, clock.second);
  return asUtc - Math.floor(timeMs / 1000) * 1000;
}

/**
 * The instant a San Francisco wall clock reads the given time. A time repeated
 * when clocks fall back resolves to its first occurrence. A time skipped when
 * they spring forward resolves to the instant of the jump, so a scrubber
 * dragged across that hour never runs backward.
 */
export function sfWallTime(year: number, month: number, day: number, minutes: number): number {
  const naive = Date.UTC(year, month - 1, day) + minutes * MINUTE_MS;
  const first = naive - sfOffsetMs(naive);
  const second = naive - sfOffsetMs(first);
  if (sfOffsetMs(second) === sfOffsetMs(first)) return second;

  let before = Math.min(first, second);
  let after = Math.max(first, second);
  const offsetBefore = sfOffsetMs(before);
  while (after - before > 1000) {
    const middle = (before + after) / 2;
    if (sfOffsetMs(middle) === offsetBefore) before = middle;
    else after = middle;
  }
  return Math.floor(after / 1000) * 1000;
}

/** The instant today (in San Francisco) when the wall clock reads `minutes` past midnight. */
export function sfTimeOnSameDay(referenceMs: number, minutes: number): number {
  const clock = clockParts(referenceMs);
  return sfWallTime(clock.year, clock.month, clock.day, minutes);
}

/** "1:47 PM" */
export function formatSfTime(timeMs: number): string {
  const clock = clockParts(timeMs);
  const hour = clock.hour % 12 === 0 ? 12 : clock.hour % 12;
  return hour + ":" + (clock.minute < 10 ? "0" : "") + clock.minute + (clock.hour < 12 ? " AM" : " PM");
}

/** "1:47 PM" for a number of minutes past midnight. */
export function formatMinutes(minutes: number): string {
  const whole = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const hour24 = Math.floor(whole / 60);
  const minute = whole % 60;
  const hour = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return hour + ":" + (minute < 10 ? "0" : "") + minute + (hour24 < 12 ? " AM" : " PM");
}

// ── Events of the day ───────────────────────────────────────────────────────

export interface SunDay {
  /** Instants, or null on a day the event does not happen. */
  sunrise: number | null;
  sunset: number | null;
  solarNoon: number;
  /** The sun's lowest point, about twelve hours from solar noon. */
  solarMidnight: number;
  /** Highest apparent elevation of the day, in degrees. */
  peakElevation: number;
}

function refine(
  low: number,
  high: number,
  value: (timeMs: number) => number
): number {
  let a = low;
  let b = high;
  const rising = value(b) > value(a);
  for (let i = 0; i < 24; i++) {
    const mid = (a + b) / 2;
    if (value(mid) > 0 === rising) b = mid;
    else a = mid;
  }
  return (a + b) / 2;
}

/** Sunrise, sunset and solar noon for the San Francisco calendar day containing `timeMs`. */
export function sunDay(
  timeMs: number,
  latitude: number = SF_LATITUDE,
  longitude: number = SF_LONGITUDE
): SunDay {
  const start = sfTimeOnSameDay(timeMs, 0);
  const end = sfTimeOnSameDay(timeMs, 1440);
  const step = 5 * MINUTE_MS;
  const horizon = (at: number) => sunPosition(at, latitude, longitude).geometric - SUNRISE_ELEVATION;
  const meridian = (at: number) => sunPosition(at, latitude, longitude).hourAngle;

  let sunrise: number | null = null;
  let sunset: number | null = null;
  let solarNoon = (start + end) / 2;
  let previousTime = start;
  let previous = sunPosition(start, latitude, longitude);

  for (let at = start + step; at <= end; at += step) {
    const current = sunPosition(at, latitude, longitude);
    const before = previous.geometric - SUNRISE_ELEVATION;
    const after = current.geometric - SUNRISE_ELEVATION;
    if (before <= 0 && after > 0 && sunrise === null) sunrise = refine(previousTime, at, horizon);
    if (before > 0 && after <= 0) sunset = refine(previousTime, at, horizon);
    // The hour angle wraps from +180 to -180 at solar midnight; only the crossing near zero is noon.
    if (previous.hourAngle < 0 && current.hourAngle >= 0 && current.hourAngle - previous.hourAngle < 90) {
      solarNoon = refine(previousTime, at, meridian);
    }
    previous = current;
    previousTime = at;
  }

  const midnightAfter = solarNoon + DAY_MS / 2;
  return {
    sunrise,
    sunset,
    solarNoon,
    solarMidnight: midnightAfter <= end ? midnightAfter : solarNoon - DAY_MS / 2,
    peakElevation: sunPosition(solarNoon, latitude, longitude).elevation,
  };
}
