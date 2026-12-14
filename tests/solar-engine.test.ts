import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import vm from "node:vm";
import { OUTPUT, renderBootModule } from "../scripts/build-solar-boot.mjs";
import { themeToCss } from "@/lib/solar/apply";
import { SOLAR_BOOT_SCRIPT } from "@/lib/solar/boot-script.generated";
import {
  BLACK,
  WHITE,
  contrast,
  labToRgb,
  luminance,
  mixLab,
  over,
  parseHex,
  quantize,
  rgbToLab,
  toHex,
  toRgba,
  type Rgb,
} from "@/lib/solar/color";
import {
  SOLAR_MODES,
  SOLAR_MODE_KEY,
  parseSolarMode,
  solarMoment,
  sunVector,
  type SolarMode,
} from "@/lib/solar/moment";
import {
  ELEVATION_KNOTS,
  PHASE_ORDER,
  T_BLUE_HOUR,
  T_GOLDEN_HOUR,
  T_NEON,
  T_SUNLIT,
  T_WARM,
  elevationToT,
  phaseLabel,
  phaseOf,
  tToElevation,
  type SolarPhase,
} from "@/lib/solar/phase";
import { sfTimeOnSameDay, sfWallTime, sunDay, sunPosition } from "@/lib/solar/sun";
import { EQUAL_CONTRAST_LUMINANCE, buildTheme } from "@/lib/solar/theme";
import * as wcag from "./support/wcag";

const MINUTE = 60_000;

function near(actual: number, expected: number, tolerance: number, what: string) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${what}: ${actual} is not within ${tolerance} of ${expected}`
  );
}

describe("sun elevation to theme parameter", () => {
  it("anchors each phase to a sun elevation", () => {
    assert.equal(elevationToT(-12), T_NEON);
    assert.equal(elevationToT(-5), T_BLUE_HOUR);
    assert.equal(elevationToT(3), T_GOLDEN_HOUR);
    assert.equal(elevationToT(11), T_WARM);
    assert.equal(elevationToT(22), T_SUNLIT);
    assert.deepEqual([T_NEON, T_BLUE_HOUR, T_GOLDEN_HOUR, T_WARM, T_SUNLIT], [0, 0.25, 0.5, 0.75, 1]);
  });

  it("is flat at full night and full day", () => {
    for (const elevation of [-90, -40, -18, -12.0001]) assert.equal(elevationToT(elevation), 0);
    for (const elevation of [22.0001, 29.2, 75.7, 90]) assert.equal(elevationToT(elevation), 1);
  });

  it("is continuous and never decreases as the sun climbs", () => {
    let previous = elevationToT(-20);
    for (let elevation = -20; elevation <= 30; elevation += 0.01) {
      const t = elevationToT(elevation);
      assert.ok(t >= previous, `t fell at ${elevation}°`);
      assert.ok(t - previous < 0.0004, `t jumped at ${elevation}°`);
      assert.ok(t >= 0 && t <= 1);
      previous = t;
    }
  });

  it("inverts cleanly between the knots", () => {
    for (let t = 0; t <= 1; t += 0.01) near(elevationToT(tToElevation(t)), t, 1e-12, `t=${t}`);
    for (let elevation = -12; elevation <= 22; elevation += 0.25) {
      near(tToElevation(elevationToT(elevation)), elevation, 1e-9, `${elevation}°`);
    }
    assert.equal(tToElevation(-1), ELEVATION_KNOTS[0][0]);
    assert.equal(tToElevation(2), ELEVATION_KNOTS[ELEVATION_KNOTS.length - 1][0]);
  });

  it("names the five phases, each centred on its anchor", () => {
    assert.deepEqual(PHASE_ORDER, ["neon", "blue", "golden", "warm", "sunlit"]);
    const anchors: Array<[number, SolarPhase]> = [
      [T_NEON, "neon"],
      [T_BLUE_HOUR, "blue"],
      [T_GOLDEN_HOUR, "golden"],
      [T_WARM, "warm"],
      [T_SUNLIT, "sunlit"],
    ];
    for (const [t, phase] of anchors) assert.equal(phaseOf(t), phase);
    assert.equal(phaseOf(0.1249), "neon");
    assert.equal(phaseOf(0.125), "blue");
    assert.equal(phaseOf(0.6249), "golden");
    assert.equal(phaseOf(0.875), "sunlit");

    let index = 0;
    for (let t = 0; t <= 1; t += 0.001) {
      const now = PHASE_ORDER.indexOf(phaseOf(t));
      assert.ok(now === index || now === index + 1, `phases out of order at t=${t}`);
      index = now;
    }
    assert.equal(index, PHASE_ORDER.length - 1);
  });

  it("labels the phases the way the dial reads them", () => {
    assert.equal(phaseLabel("sunlit", true), "Sunlit");
    assert.equal(phaseLabel("sunlit", false), "Sunlit");
    assert.equal(phaseLabel("golden", true), "Golden Hour");
    assert.equal(phaseLabel("golden", false), "Golden Hour");
    assert.equal(phaseLabel("neon", false), "Neon Fog");
    assert.equal(phaseLabel("blue", false), "Blue Hour");
    assert.equal(phaseLabel("blue", true), "First Light");
    assert.equal(phaseLabel("warm", false), "Warm Afternoon");
    assert.equal(phaseLabel("warm", true), "Morning Light");
  });
});

describe("solar moment: live, locked and scrubbed", () => {
  const DECEMBER_NOW = Date.parse("2026-12-11T21:47:00Z");

  it("follows the real sun in auto mode", () => {
    for (const iso of ["2026-12-11T21:47:00Z", "2026-12-12T00:30:00Z", "2026-12-12T09:00:00Z", "2026-06-21T13:10:00Z"]) {
      const now = Date.parse(iso);
      const moment = solarMoment("auto", now);
      const position = sunPosition(now);
      assert.equal(moment.timeMs, now);
      assert.equal(moment.elevation, position.elevation);
      assert.equal(moment.azimuth, position.azimuth);
      assert.equal(moment.t, elevationToT(position.elevation));
    }
  });

  it("walks a December day through every phase and back", () => {
    const at = (minutes: number) => solarMoment("auto", sfWallTime(2026, 12, 11, minutes));
    assert.equal(phaseOf(at(0).t), "neon");
    assert.equal(at(0).t, 0);
    assert.equal(phaseLabel(phaseOf(at(6 * 60 + 40).t), at(6 * 60 + 40).rising), "First Light");
    assert.equal(phaseLabel(phaseOf(at(7 * 60 + 35).t), at(7 * 60 + 35).rising), "Golden Hour");
    assert.equal(phaseLabel(phaseOf(at(8 * 60 + 40).t), at(8 * 60 + 40).rising), "Morning Light");
    assert.equal(phaseOf(at(12 * 60).t), "sunlit");
    assert.equal(at(12 * 60).t, 1);
    assert.equal(phaseLabel(phaseOf(at(15 * 60 + 30).t), at(15 * 60 + 30).rising), "Warm Afternoon");
    assert.equal(phaseLabel(phaseOf(at(16 * 60 + 30).t), at(16 * 60 + 30).rising), "Golden Hour");
    near(at(16 * 60 + 30).t, 0.5, 0.02, "golden hour at 4:30 PM");
    assert.equal(phaseLabel(phaseOf(at(17 * 60 + 25).t), at(17 * 60 + 25).rising), "Blue Hour");
    assert.equal(phaseOf(at(19 * 60).t), "neon");
    assert.equal(at(23 * 60 + 59).t, 0);
  });

  it("drifts by less than one percent of the range per minute, every minute of the year's extremes", () => {
    for (const [year, month, day] of [
      [2026, 3, 8],
      [2026, 6, 21],
      [2026, 11, 1],
      [2026, 12, 21],
    ]) {
      const start = sfWallTime(year, month, day, 0);
      const end = sfTimeOnSameDay(start, 1440);
      let previous = solarMoment("auto", start).t;
      const seen = new Set<SolarPhase>();
      for (let at = start + MINUTE; at <= end; at += MINUTE) {
        const t = solarMoment("auto", at).t;
        assert.ok(Math.abs(t - previous) < 0.013, `${year}-${month}-${day}: t moved ${t - previous} in a minute`);
        seen.add(phaseOf(t));
        previous = t;
      }
      assert.equal(seen.size, PHASE_ORDER.length);
    }
  });

  it("locks Sunlit to full day at any hour, depicting today's solar noon", () => {
    for (const now of [DECEMBER_NOW, Date.parse("2026-12-12T09:00:00Z"), Date.parse("2026-06-21T07:30:00Z")]) {
      const moment = solarMoment("sunlit", now);
      assert.equal(moment.t, 1);
      assert.equal(moment.timeMs, sunDay(now).solarNoon);
      assert.ok(moment.elevation > 25);
      near(moment.azimuth, 180, 0.2, "sun due south");
    }
  });

  it("locks Neon Fog to full night at any hour, depicting solar midnight", () => {
    for (const now of [DECEMBER_NOW, Date.parse("2026-12-11T20:00:00Z"), Date.parse("2026-06-21T20:00:00Z")]) {
      const moment = solarMoment("neon", now);
      assert.equal(moment.t, 0);
      assert.equal(moment.timeMs, sunDay(now).solarMidnight);
      assert.ok(moment.elevation < -25);
    }
  });

  it("lets a scrubbed time override any mode", () => {
    for (const mode of SOLAR_MODES) {
      const noon = solarMoment(mode, DECEMBER_NOW, 12 * 60);
      assert.equal(noon.timeMs, sfWallTime(2026, 12, 11, 12 * 60));
      assert.equal(noon.t, 1);
      const night = solarMoment(mode, DECEMBER_NOW, 2 * 60);
      assert.equal(night.t, 0);
      const dusk = solarMoment(mode, DECEMBER_NOW, 16 * 60 + 30);
      assert.equal(dusk.t, elevationToT(sunPosition(sfWallTime(2026, 12, 11, 16 * 60 + 30)).elevation));
      assert.ok(dusk.t > 0.4 && dusk.t < 0.6);
    }
  });

  it("scrubs smoothly from midnight to midnight", () => {
    let previous = solarMoment("auto", DECEMBER_NOW, 0).t;
    for (let minutes = 1; minutes <= 1440; minutes++) {
      const t = solarMoment("auto", DECEMBER_NOW, minutes).t;
      assert.ok(Math.abs(t - previous) < 0.013, `minute ${minutes}`);
      previous = t;
    }
  });

  it("reuses the day's events when they are passed in", () => {
    const day = sunDay(DECEMBER_NOW);
    assert.deepEqual(solarMoment("sunlit", DECEMBER_NOW, null, day), solarMoment("sunlit", DECEMBER_NOW));
    assert.deepEqual(solarMoment("neon", DECEMBER_NOW, null, day), solarMoment("neon", DECEMBER_NOW));
  });

  it("knows morning light from afternoon light", () => {
    assert.equal(solarMoment("auto", sfWallTime(2026, 12, 11, 9 * 60)).rising, true);
    assert.equal(solarMoment("auto", sfWallTime(2026, 12, 11, 15 * 60)).rising, false);
  });

  it("points the sun across a north-up map", () => {
    const east = sunVector(90, 0);
    near(east.x, 1, 1e-12, "east x");
    near(east.y, 0, 1e-12, "east y");
    const south = sunVector(180, 0);
    near(south.x, 0, 1e-12, "south x");
    near(south.y, 1, 1e-12, "south y");
    const west = sunVector(270, 30);
    near(west.x, -Math.cos(Math.PI / 6), 1e-12, "west x");
    const overhead = sunVector(123, 90);
    near(Math.hypot(overhead.x, overhead.y), 0, 1e-12, "overhead");
    const below = sunVector(45, -30);
    near(Math.hypot(below.x, below.y), 1, 1e-12, "below the horizon");
  });

  it("reads the stored mode and treats anything else as live", () => {
    assert.equal(SOLAR_MODE_KEY, "zap.solar-mode");
    assert.deepEqual(SOLAR_MODES, ["auto", "sunlit", "neon"]);
    assert.equal(parseSolarMode('"sunlit"'), "sunlit");
    assert.equal(parseSolarMode('"neon"'), "neon");
    assert.equal(parseSolarMode('"auto"'), "auto");
    for (const raw of [null, undefined, "", "sunlit", "neon", '"dark"', "{}", "null", '"SUNLIT"']) {
      assert.equal(parseSolarMode(raw), "auto");
    }
    for (const mode of SOLAR_MODES) assert.equal(parseSolarMode(JSON.stringify(mode)), mode);
  });
});

describe("color math", () => {
  const SAMPLES = ["#000000", "#ffffff", "#dd4a1f", "#ffb24a", "#5a60c8", "#0a0b10", "#f6f1e8", "#33ff99", "#808080"];

  function bytes(rgb: Rgb): wcag.Rgb {
    return [Math.round(rgb[0] * 255), Math.round(rgb[1] * 255), Math.round(rgb[2] * 255)];
  }

  it("parses and prints hex colors both ways", () => {
    for (const hex of SAMPLES) assert.equal(toHex(parseHex(hex)), hex);
    assert.deepEqual(parseHex("#fff"), WHITE);
    assert.equal(toRgba(parseHex("#dd4a1f"), 0.5), "rgba(221, 74, 31, 0.5)");
  });

  it("agrees with an independent WCAG implementation", () => {
    for (const a of SAMPLES) {
      near(luminance(parseHex(a)), wcag.luminance(bytes(parseHex(a))), 1e-9, `luminance of ${a}`);
      for (const b of SAMPLES) {
        near(
          contrast(parseHex(a), parseHex(b)),
          wcag.contrast(bytes(parseHex(a)), bytes(parseHex(b))),
          1e-9,
          `contrast of ${a} on ${b}`
        );
      }
    }
    assert.equal(luminance(BLACK), 0);
    near(luminance(WHITE), 1, 1e-12, "white");
    near(contrast(BLACK, WHITE), 21, 1e-9, "black on white");
  });

  it("round-trips through OKLab", () => {
    for (const hex of SAMPLES) {
      const back = labToRgb(rgbToLab(parseHex(hex)));
      assert.equal(toHex(quantize(back)), hex);
    }
    const black = rgbToLab(BLACK);
    const white = rgbToLab(WHITE);
    near(black[0], 0, 1e-6, "black lightness");
    near(white[0], 1, 1e-3, "white lightness");
    near(Math.hypot(white[1], white[2]), 0, 1e-3, "white chroma");
  });

  it("mixes from one end to the other without overshoot", () => {
    const a = rgbToLab(parseHex("#dd4a1f"));
    const b = rgbToLab(parseHex("#5a60c8"));
    assert.deepEqual(mixLab(a, b, 0), a);
    assert.deepEqual(mixLab(a, b, 1), b);
    let previous = luminance(labToRgb(a));
    const end = luminance(labToRgb(b));
    for (let weight = 0.05; weight <= 1; weight += 0.05) {
      const mixed = mixLab(a, b, weight);
      for (let channel = 0; channel < 3; channel++) {
        assert.ok(mixed[channel] >= Math.min(a[channel], b[channel]) - 1e-12);
        assert.ok(mixed[channel] <= Math.max(a[channel], b[channel]) + 1e-12);
      }
      const now = luminance(labToRgb(mixed));
      assert.ok(Math.abs(now - previous) < Math.abs(end - luminance(labToRgb(a))) * 0.2 + 0.02);
      previous = now;
    }
  });

  it("composites like the browser does", () => {
    const top = parseHex("#dd4a1f");
    const bottom = parseHex("#0a0b10");
    assert.deepEqual(over(top, 0, bottom), bottom);
    assert.deepEqual(over(top, 1, bottom), top);
    const half = over(top, 0.5, bottom);
    const reference = wcag.over({ rgb: bytes(top), alpha: 0.5 }, bytes(bottom));
    for (let channel = 0; channel < 3; channel++) near(half[channel] * 255, reference[channel], 1e-9, "channel");
  });

  it("puts the ink flip where black and white text read equally well", () => {
    const gray = Math.pow(EQUAL_CONTRAST_LUMINANCE, 1 / 2.2);
    assert.ok(gray > 0 && gray < 1);
    const onBlack = (EQUAL_CONTRAST_LUMINANCE + 0.05) / 0.05;
    const onWhite = 1.05 / (EQUAL_CONTRAST_LUMINANCE + 0.05);
    near(onBlack, onWhite, 1e-12, "equal contrast");
    assert.ok(onBlack > 4.5, "the worst point of the whole curve still clears AA");
    near(onBlack, 4.583, 0.001, "contrast at the crossover");
  });
});

describe("pre-paint boot script", () => {
  it("is in step with its sources", async () => {
    assert.equal(
      await readFile(OUTPUT, "utf8"),
      await renderBootModule(),
      "src/lib/solar/boot-script.generated.ts is stale. Run: npm run build:solar"
    );
  });

  it("cannot close its own script tag and stays small", () => {
    assert.ok(!/<\/script/i.test(SOLAR_BOOT_SCRIPT));
    assert.ok(SOLAR_BOOT_SCRIPT.length < 32_000, `${SOLAR_BOOT_SCRIPT.length} bytes`);
  });

  function boot(stored: string | null | Error, nowMs: number) {
    const style = new Map<string, string>();
    const attributes = new Map<string, string>();
    const meta = new Map<string, string>();
    const documentElement = {
      style: { setProperty: (name: string, value: string) => style.set(name, value) },
      setAttribute: (name: string, value: string) => attributes.set(name, value),
      ownerDocument: {
        querySelector: () => ({ setAttribute: (name: string, value: string) => meta.set(name, value) }),
      },
    };
    const window = {
      localStorage: {
        getItem(key: string) {
          assert.equal(key, SOLAR_MODE_KEY);
          if (stored instanceof Error) throw stored;
          return stored;
        },
      },
    };
    class FrozenDate extends Date {
      static now() {
        return nowMs;
      }
    }
    vm.runInNewContext(SOLAR_BOOT_SCRIPT, { window, document: { documentElement }, Date: FrozenDate, Intl, Math });
    return { style, attributes, meta };
  }

  function expected(mode: SolarMode, nowMs: number) {
    const moment = solarMoment(mode, nowMs);
    return buildTheme({ t: moment.t, sun: moment.sun });
  }

  const NIGHT = Date.parse("2026-12-12T09:00:00Z");
  const NOON = Date.parse("2026-12-11T20:03:00Z");
  const DUSK = Date.parse("2026-12-12T00:30:00Z");

  it("paints the theme for the San Francisco sun before React loads", () => {
    for (const [now, polarity] of [
      [NIGHT, "night"],
      [NOON, "day"],
      [DUSK, "day"],
    ] as const) {
      const { style, attributes, meta } = boot(null, now);
      const theme = expected("auto", now);
      assert.equal(theme.polarity, polarity);
      for (const [name, value] of Object.entries(theme.vars)) assert.equal(style.get(name), value, name);
      assert.equal(style.get("color-scheme"), polarity === "day" ? "light" : "dark");
      assert.equal(attributes.get("data-polarity"), polarity);
      assert.equal(meta.get("content"), theme.themeColor);
    }
  });

  it("honors a stored lock, so a reload never flashes the other theme", () => {
    const sunlitAtNight = boot('"sunlit"', NIGHT);
    assert.equal(sunlitAtNight.style.get("--bg"), expected("sunlit", NIGHT).vars["--bg"]);
    assert.equal(sunlitAtNight.attributes.get("data-polarity"), "day");

    const neonAtNoon = boot('"neon"', NOON);
    assert.equal(neonAtNoon.style.get("--bg"), expected("neon", NOON).vars["--bg"]);
    assert.equal(neonAtNoon.attributes.get("data-polarity"), "night");
  });

  it("falls back to live when storage is blocked or holds junk", () => {
    const blocked = boot(new Error("SecurityError"), NIGHT);
    assert.equal(blocked.style.get("--bg"), expected("auto", NIGHT).vars["--bg"]);
    const junk = boot("not json", NOON);
    assert.equal(junk.style.get("--bg"), expected("auto", NOON).vars["--bg"]);
  });

  it("leaves the server-rendered daylight in place if anything throws", () => {
    assert.doesNotThrow(() =>
      vm.runInNewContext(SOLAR_BOOT_SCRIPT, { window: {}, document: {}, Date, Intl, Math })
    );
  });

  it("matches the server-rendered default when locked to Sunlit", () => {
    const css = themeToCss(buildTheme({ t: T_SUNLIT }));
    assert.ok(css.startsWith(":root{color-scheme:light;"));
    const { style } = boot('"sunlit"', NIGHT);
    for (const name of ["--bg", "--surface", "--ink", "--ink-dim", "--edge"]) {
      assert.ok(css.includes(`${name}:${style.get(name)};`), name);
    }
  });
});
