import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SF_LATITUDE,
  SF_LONGITUDE,
  SF_TIME_ZONE,
  SUNRISE_ELEVATION,
  formatMinutes,
  formatSfTime,
  sfClock,
  sfTimeOnSameDay,
  sfWallTime,
  sunDay,
  sunPosition,
} from "@/lib/solar/sun";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/**
 * Published sunrise, sunset and solar noon for San Francisco, in UTC, taken
 * from sunrise-sunset.org for 37.7749, -122.4194. Sunset falls on the next
 * UTC day.
 */
const PUBLISHED = [
  { day: [2026, 3, 20], sunrise: "2026-03-20T14:12:26Z", sunset: "2026-03-21T02:21:37Z", noon: "2026-03-20T20:17:01Z" },
  { day: [2026, 6, 21], sunrise: "2026-06-21T12:48:05Z", sunset: "2026-06-22T03:35:04Z", noon: "2026-06-21T20:11:34Z" },
  { day: [2026, 9, 22], sunrise: "2026-09-22T13:57:46Z", sunset: "2026-09-23T02:06:45Z", noon: "2026-09-22T20:02:16Z" },
  { day: [2026, 12, 11], sunrise: "2026-12-11T15:15:06Z", sunset: "2026-12-12T00:51:01Z", noon: "2026-12-11T20:03:04Z" },
  { day: [2026, 12, 21], sunrise: "2026-12-21T15:21:26Z", sunset: "2026-12-22T00:54:22Z", noon: "2026-12-21T20:07:54Z" },
] as const;

/** Earth's axial tilt in 2026, the sun's declination at a solstice. */
const OBLIQUITY = 23.436;

function near(actual: number, expected: number, tolerance: number, what: string) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${what}: ${actual} is not within ${tolerance} of ${expected}`
  );
}

function middayOf([year, month, day]: readonly [number, number, number]): number {
  return sfWallTime(year, month, day, 720);
}

describe("solar position over San Francisco", () => {
  it("is anchored at San Francisco in Pacific time", () => {
    assert.equal(SF_LATITUDE, 37.7749);
    assert.equal(SF_LONGITUDE, -122.4194);
    assert.equal(SF_TIME_ZONE, "America/Los_Angeles");
  });

  it("matches published sunrise, sunset and solar noon through the year", () => {
    for (const row of PUBLISHED) {
      const events = sunDay(middayOf(row.day));
      assert.ok(events.sunrise !== null && events.sunset !== null);
      const label = row.day.join("-");
      near(events.sunrise, Date.parse(row.sunrise), 45 * SECOND, `${label} sunrise`);
      near(events.sunset, Date.parse(row.sunset), 45 * SECOND, `${label} sunset`);
      near(events.solarNoon, Date.parse(row.noon), 10 * SECOND, `${label} solar noon`);
    }
  });

  it("puts the noon sun at 90° minus latitude plus declination", () => {
    const june = sunPosition(sunDay(middayOf([2026, 6, 21])).solarNoon);
    const december = sunPosition(sunDay(middayOf([2026, 12, 21])).solarNoon);
    near(june.geometric, 90 - SF_LATITUDE + OBLIQUITY, 0.02, "June solstice noon");
    near(december.geometric, 90 - SF_LATITUDE - OBLIQUITY, 0.02, "December solstice noon");
    near(june.azimuth, 180, 0.1, "noon bearing in June");
    near(december.azimuth, 180, 0.1, "noon bearing in December");
    near(june.hourAngle, 0, 0.01, "noon hour angle");
  });

  it("rises in the east and sets in the west, further north in summer", () => {
    const equinox = sunDay(middayOf([2026, 3, 20]));
    const summer = sunDay(middayOf([2026, 6, 21]));
    const winter = sunDay(middayOf([2026, 12, 21]));
    assert.ok(equinox.sunrise && equinox.sunset && summer.sunrise && summer.sunset && winter.sunrise);

    near(sunPosition(equinox.sunrise).azimuth, 90, 1.5, "equinox sunrise bearing");
    near(sunPosition(equinox.sunset).azimuth, 270, 1.5, "equinox sunset bearing");

    // cos(bearing) = sin(declination) / cos(latitude) on a flat horizon.
    const swing =
      (Math.acos(Math.sin((OBLIQUITY * Math.PI) / 180) / Math.cos((SF_LATITUDE * Math.PI) / 180)) * 180) /
      Math.PI;
    near(sunPosition(summer.sunrise).azimuth, swing, 1.5, "summer sunrise bearing");
    near(sunPosition(summer.sunset).azimuth, 360 - swing, 1.5, "summer sunset bearing");
    near(sunPosition(winter.sunrise).azimuth, 180 - swing, 1.5, "winter sunrise bearing");
  });

  it("defines sunrise and sunset by the upper limb on a refracted horizon", () => {
    for (const row of PUBLISHED) {
      const events = sunDay(middayOf(row.day));
      assert.ok(events.sunrise !== null && events.sunset !== null);
      near(sunPosition(events.sunrise).geometric, SUNRISE_ELEVATION, 0.01, "sunrise elevation");
      near(sunPosition(events.sunset).geometric, SUNRISE_ELEVATION, 0.01, "sunset elevation");
      assert.ok(sunPosition(events.sunrise).hourAngle < 0);
      assert.ok(sunPosition(events.sunset).hourAngle > 0);
    }
  });

  it("lifts the apparent sun by about half a degree at the horizon and almost nothing overhead", () => {
    const events = sunDay(middayOf([2026, 6, 21]));
    assert.ok(events.sunrise !== null);
    const horizon = sunPosition(events.sunrise);
    near(horizon.elevation - horizon.geometric, 0.5, 0.2, "refraction at the horizon");
    const noon = sunPosition(events.solarNoon);
    assert.ok(noon.elevation - noon.geometric < 0.01);
    assert.ok(noon.elevation >= noon.geometric);
    near(events.peakElevation, noon.elevation, 1e-9, "peak elevation");
  });

  it("moves without a jump at any minute of the day, at any time of year", () => {
    for (const row of PUBLISHED) {
      const start = sfTimeOnSameDay(middayOf(row.day), 0);
      let previous = sunPosition(start).elevation;
      for (let minute = 1; minute <= 1440; minute++) {
        const elevation = sunPosition(start + minute * MINUTE).elevation;
        // The sky turns 0.25° a minute; refraction just under the horizon adds to that.
        assert.ok(
          Math.abs(elevation - previous) < 0.4,
          `${row.day.join("-")} minute ${minute}: ${previous} to ${elevation}`
        );
        previous = elevation;
      }
    }
  });

  it("climbs all morning and sinks all afternoon", () => {
    for (const row of PUBLISHED) {
      const noon = sunDay(middayOf(row.day)).solarNoon;
      for (let minute = -700; minute < 700; minute++) {
        const before = sunPosition(noon + minute * MINUTE).elevation;
        const after = sunPosition(noon + (minute + 1) * MINUTE).elevation;
        if (minute < -2) assert.ok(after > before, `${row.day.join("-")} ${minute} minutes from noon`);
        if (minute > 2) assert.ok(after < before, `${row.day.join("-")} ${minute} minutes from noon`);
      }
    }
  });

  it("puts solar midnight twelve hours from noon, with the sun far below the horizon", () => {
    for (const row of PUBLISHED) {
      const events = sunDay(middayOf(row.day));
      near(Math.abs(events.solarMidnight - events.solarNoon), 12 * HOUR, 1, "noon to midnight");
      assert.ok(sunPosition(events.solarMidnight).elevation < -25);
      const start = sfTimeOnSameDay(middayOf(row.day), 0);
      assert.ok(events.solarMidnight >= start && events.solarMidnight <= start + 25 * HOUR);
    }
  });
});

describe("San Francisco wall clock", () => {
  it("reads Pacific Standard Time in winter and Daylight Time in summer", () => {
    const winter = sfClock(Date.parse("2026-12-11T21:47:30Z"));
    assert.deepEqual(
      [winter.year, winter.month, winter.day, winter.hour, winter.minute, winter.second],
      [2026, 12, 11, 13, 47, 30]
    );
    assert.equal(winter.minutes, 13 * 60 + 47.5);

    const summer = sfClock(Date.parse("2026-06-21T20:11:00Z"));
    assert.deepEqual([summer.month, summer.day, summer.hour, summer.minute], [6, 21, 13, 11]);
  });

  it("rolls the date at San Francisco midnight, not UTC midnight", () => {
    const lateEvening = sfClock(Date.parse("2026-12-12T07:59:59Z"));
    assert.deepEqual([lateEvening.day, lateEvening.hour, lateEvening.minute], [11, 23, 59]);
    const midnight = sfClock(Date.parse("2026-12-12T08:00:00Z"));
    assert.deepEqual([midnight.day, midnight.hour, midnight.minutes], [12, 0, 0]);
  });

  it("finds the instant for a wall-clock time and reads it back", () => {
    for (const [year, month, day] of [
      [2026, 1, 15],
      [2026, 3, 7],
      [2026, 3, 9],
      [2026, 7, 4],
      [2026, 10, 31],
      [2026, 11, 2],
      [2026, 12, 31],
    ]) {
      for (const minutes of [0, 1, 119, 180, 479, 720, 1005, 1439]) {
        const clock = sfClock(sfWallTime(year, month, day, minutes));
        assert.deepEqual(
          [clock.year, clock.month, clock.day, clock.minutes],
          [year, month, day, minutes],
          `${year}-${month}-${day} ${minutes}`
        );
      }
    }
  });

  it("handles the 23-hour day when clocks spring forward", () => {
    const start = sfWallTime(2026, 3, 8, 0);
    assert.equal(new Date(start).toISOString(), "2026-03-08T08:00:00.000Z");
    assert.equal(sfTimeOnSameDay(start, 1440) - start, 23 * HOUR);

    assert.equal(sfClock(Date.parse("2026-03-08T09:59:59Z")).hour, 1);
    assert.equal(sfClock(Date.parse("2026-03-08T10:00:00Z")).hour, 3);

    // 2:00 to 3:00 AM does not exist that morning: it resolves to the jump itself.
    assert.equal(new Date(sfWallTime(2026, 3, 8, 90)).toISOString(), "2026-03-08T09:30:00.000Z");
    assert.equal(new Date(sfWallTime(2026, 3, 8, 120)).toISOString(), "2026-03-08T10:00:00.000Z");
    assert.equal(new Date(sfWallTime(2026, 3, 8, 150)).toISOString(), "2026-03-08T10:00:00.000Z");
    assert.equal(new Date(sfWallTime(2026, 3, 8, 180)).toISOString(), "2026-03-08T10:00:00.000Z");
    assert.equal(new Date(sfWallTime(2026, 3, 8, 210)).toISOString(), "2026-03-08T10:30:00.000Z");
  });

  it("handles the 25-hour day when clocks fall back", () => {
    const start = sfWallTime(2026, 11, 1, 0);
    assert.equal(new Date(start).toISOString(), "2026-11-01T07:00:00.000Z");
    assert.equal(sfTimeOnSameDay(start, 1440) - start, 25 * HOUR);

    // 1:30 AM happens twice; the first one is meant.
    assert.equal(new Date(sfWallTime(2026, 11, 1, 90)).toISOString(), "2026-11-01T08:30:00.000Z");
    assert.equal(new Date(sfWallTime(2026, 11, 1, 150)).toISOString(), "2026-11-01T10:30:00.000Z");
  });

  it("never moves the wall clock backward as the scrubber moves forward", () => {
    for (const [year, month, day] of [
      [2026, 3, 8],
      [2026, 11, 1],
      [2026, 12, 11],
    ]) {
      let previous = -Infinity;
      for (let minutes = 0; minutes <= 1440; minutes += 5) {
        const at = sfWallTime(year, month, day, minutes);
        assert.ok(at >= previous, `${year}-${month}-${day} ${minutes}`);
        previous = at;
      }
    }
  });

  it("keeps sunrise before noon before sunset on daylight-saving days", () => {
    for (const day of [
      [2026, 3, 8],
      [2026, 11, 1],
    ] as const) {
      const events = sunDay(middayOf(day));
      assert.ok(events.sunrise !== null && events.sunset !== null);
      assert.ok(events.sunrise < events.solarNoon && events.solarNoon < events.sunset);
      const start = sfWallTime(day[0], day[1], day[2], 0);
      assert.ok(events.sunrise > start && events.sunset < sfTimeOnSameDay(start, 1440));
    }
  });

  it("formats times the way the dial shows them", () => {
    assert.equal(formatSfTime(Date.parse("2026-12-11T21:47:30Z")), "1:47 PM");
    assert.equal(formatSfTime(Date.parse("2026-12-11T08:00:00Z")), "12:00 AM");
    assert.equal(formatSfTime(Date.parse("2026-12-11T20:05:00Z")), "12:05 PM");
    assert.equal(formatSfTime(Date.parse("2026-06-21T12:48:05Z")), "5:48 AM");
    assert.equal(formatMinutes(0), "12:00 AM");
    assert.equal(formatMinutes(719.6), "12:00 PM");
    assert.equal(formatMinutes(827), "1:47 PM");
    assert.equal(formatMinutes(1440), "12:00 AM");
    assert.equal(formatMinutes(-5), "11:55 PM");
  });

  it("reports the day's events on the San Francisco calendar day", () => {
    const events = sunDay(Date.parse("2026-12-11T23:30:00Z"));
    assert.ok(events.sunrise !== null && events.sunset !== null);
    assert.equal(formatSfTime(events.sunrise), "7:15 AM");
    assert.equal(formatSfTime(events.sunset), "4:50 PM");
    assert.equal(formatSfTime(events.solarNoon), "12:03 PM");
    near(events.peakElevation, 29.2, 0.1, "December 11 peak elevation");

    // Late evening in San Francisco is already tomorrow in UTC; the day must not change.
    const evening = sunDay(Date.parse("2026-12-12T06:00:00Z"));
    assert.equal(evening.sunrise, events.sunrise);
    assert.equal(evening.sunset, events.sunset);
  });
});
