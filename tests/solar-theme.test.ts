import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { FLAVORS, NEUTRAL_THEME, flavorAccent, flavorMarkInk } from "@/lib/flavors";
import { themeToCss } from "@/lib/solar/apply";
import {
  AURA_ACCENT,
  AURA_GATE,
  CROSSOVER_HALF_WIDTH,
  EQUAL_CONTRAST_LUMINANCE,
  FOG_PEAK,
  GLASS_CLUTTER,
  INK_FLIP,
  NEUTRAL_ACCENT,
  RADAR_PEAK,
  buildTheme,
  type AccentInput,
  type SolarTheme,
} from "@/lib/solar/theme";
import {
  AA,
  AAA,
  GRAPHIC,
  contrast,
  luminance,
  opaque,
  over,
  parseColor,
  screen,
  type Paint,
  type Rgb,
} from "./support/wcag";

/**
 * These tests restate, independently of the engine, where every text color is
 * used in the interface, composite those backdrops the way a browser does,
 * and measure WCAG contrast along the whole solar curve.
 */

const ROOT = join(import.meta.dirname, "..");
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

function range(from: number, to: number, step: number): number[] {
  const values: number[] = [];
  for (let i = 0; from + i * step <= to + 1e-9; i++) values.push(Math.round((from + i * step) * 1e6) / 1e6);
  return values;
}

/** The whole curve, with the stretch around the ink flip sampled finely. */
const FINE_T = [...new Set([...range(0, 1, 0.005), ...range(0.3, 0.42, 0.001), INK_FLIP - 1e-6, INK_FLIP])].sort(
  (a, b) => a - b
);
const COARSE_T = [...new Set([...range(0, 1, 0.025), ...range(0.32, 0.4, 0.01), INK_FLIP - 1e-6, INK_FLIP])].sort(
  (a, b) => a - b
);

interface Extent {
  min: number;
  max: number;
}

function extent(colors: Iterable<Rgb>): Extent {
  let min = Infinity;
  let max = -Infinity;
  for (const color of colors) {
    const y = luminance(color);
    if (y < min) min = y;
    if (y > max) max = y;
  }
  return { min, max };
}

function join2(a: Extent, b: Extent): Extent {
  return { min: Math.min(a.min, b.min), max: Math.max(a.max, b.max) };
}

/** The lowest contrast `text` has against any backdrop whose luminance lies in the extent's ends. */
function worstContrast(text: Rgb, backdrops: Extent): number {
  const y = luminance(text);
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return Math.min(ratio(y, backdrops.min), ratio(y, backdrops.max));
}

const AREAS = ["land", "parkLand", "waterInner", "waterOuter"] as const;

/**
 * Every corner of what a map area can look like under the atmosphere layers
 * of `.radar-map`, in their stacking order, each either absent or at the peak
 * strength set in globals.css.
 */
function veiledCorners(theme: SolarTheme, area: Rgb): Rgb[] {
  const v = theme.vars;
  const accent = opaque(v["--accent"]);
  const gate = opaque(v["--gate"]);
  const aura = Number(v["--aura-opacity"]);
  const fog = Number(v["--fog-opacity"]);
  const radar = Number(v["--radar-opacity"]);
  const layers: Array<(color: Rgb) => Rgb> = [
    (color) => over(parseColor(theme.map.focusFill), color),
    (color) => over(parseColor(v["--sun-glow"]), color),
    (color) => screen({ rgb: accent, alpha: AURA_ACCENT * aura }, color),
    (color) => screen({ rgb: gate, alpha: AURA_GATE * aura }, color),
    (color) => over({ rgb: opaque(v["--fog-color"]), alpha: FOG_PEAK * fog }, color),
    (color) => screen({ rgb: accent, alpha: RADAR_PEAK * radar }, color),
    (color) => over(parseColor(v["--vignette"]), color),
  ];
  const corners: Rgb[] = [];
  for (let mask = 0; mask < 1 << layers.length; mask++) {
    let color = area;
    for (let i = 0; i < layers.length; i++) if (mask & (1 << i)) color = layers[i](color);
    corners.push(color);
  }
  return corners;
}

interface Backdrops {
  /** Surfaces as they sit, untouched. */
  rest: Rgb[];
  land: Rgb[];
  water: Rgb[];
}

function backdropsOf(theme: SolarTheme): Backdrops {
  const v = theme.vars;
  const surface = opaque(v["--surface"]);
  const glass = parseColor(v["--glass"]);
  const panelGlow = parseColor(v["--panel-glow"]);

  const land = [...veiledCorners(theme, opaque(theme.map.land)), ...veiledCorners(theme, opaque(theme.map.parkLand))];
  const water = [
    ...veiledCorners(theme, opaque(theme.map.waterInner)),
    ...veiledCorners(theme, opaque(theme.map.waterOuter)),
  ];

  // Glass panels float over the map and blur it, along with whatever is drawn on it.
  const panels: Rgb[] = [surface];
  for (const behind of [...land, ...water]) {
    panels.push(over(glass, behind));
    panels.push(over(glass, over({ rgb: WHITE, alpha: GLASS_CLUTTER }, behind)));
    panels.push(over(glass, over({ rgb: BLACK, alpha: GLASS_CLUTTER }, behind)));
  }
  const rest: Rgb[] = [opaque(v["--bg"]), opaque(v["--raised"]), opaque(v["--sunk"])];
  for (const panel of panels) rest.push(panel, over(panelGlow, panel));
  return { rest, land, water };
}

/** Hover and press tints, alone and stacked (a chip on a pressed control). */
function* interactive(theme: SolarTheme, backdrops: Iterable<Rgb>): Generator<Rgb> {
  const hover = parseColor(theme.vars["--hover"]);
  const press = parseColor(theme.vars["--press"]);
  for (const backdrop of backdrops) {
    yield backdrop;
    yield over(hover, backdrop);
    const pressed = over(press, backdrop);
    yield pressed;
    yield over(hover, pressed);
  }
}

/** A colored wash (a status chip, a selected option) on a surface or on a hovered row. */
function* washed(theme: SolarTheme, wash: Paint, backdrops: Iterable<Rgb>): Generator<Rgb> {
  const hover = parseColor(theme.vars["--hover"]);
  for (const backdrop of backdrops) {
    yield over(wash, backdrop);
    yield over(wash, over(hover, backdrop));
  }
}

const WASHES = [
  "--accent-wash",
  "--stock-in-wash",
  "--stock-low-wash",
  "--stock-out-wash",
  "--stock-none-wash",
  "--amber-wash",
] as const;

/** Text colors, each with the wash it is used on (if any). */
const COLORED_INKS: Array<[ink: string, wash: string | null]> = [
  ["--accent-ink", "--accent-wash"],
  ["--stock-in-ink", "--stock-in-wash"],
  ["--stock-low-ink", "--stock-low-wash"],
  ["--stock-out-ink", "--stock-out-wash"],
  ["--stock-none-ink", "--stock-none-wash"],
  ["--amber-ink", "--amber-wash"],
  ["--sign", null],
  ...Array.from({ length: 7 }, (_, i): [string, null] => [`--tier-${i + 1}-ink`, null]),
];

interface Measured {
  [check: string]: number;
}

/** The lowest contrast of every text role in one theme. */
function measure(theme: SolarTheme): Measured {
  const v = theme.vars;
  const backdrops = backdropsOf(theme);
  const rest = extent(backdrops.rest);
  const plain = extent(interactive(theme, backdrops.rest));
  const washedExtent: Record<string, Extent> = {};
  let anyWash = plain;
  for (const name of WASHES) {
    washedExtent[name] = extent(washed(theme, parseColor(v[name]), backdrops.rest));
    anyWash = join2(anyWash, washedExtent[name]);
  }

  const ink = opaque(v["--ink"]);
  const dim = opaque(v["--ink-dim"]);
  const result: Measured = {
    "ink on anything": worstContrast(ink, anyWash),
    "ink-dim at rest": worstContrast(dim, rest),
    "ink-dim on anything": worstContrast(dim, anyWash),
    "ink-faint on plain surfaces, hovered and pressed": worstContrast(opaque(v["--ink-faint"]), plain),
    "sample tag (raised on ink)": contrast(opaque(v["--raised"]), ink),
  };
  for (const [name, wash] of COLORED_INKS) {
    const on = wash ? join2(plain, washedExtent[wash]) : plain;
    result[name] = worstContrast(opaque(v[name]), on);
  }
  const onAccent = opaque(v["--on-accent"]);
  for (const fill of ["--accent-fill", "--accent-fill-hi", "--accent-fill-lo"]) {
    result[`on-accent on ${fill}`] = contrast(onAccent, opaque(v[fill]));
  }

  const land = extent(backdrops.land);
  const water = extent(backdrops.water);
  const map = theme.map;
  for (const label of ["hoodLabel", "streetLabel", "streetLabelMinor", "parkLabel", "focusLabel", "leadLabel", "leadHover"] as const) {
    result[`map ${label}`] = worstContrast(opaque(map[label]), land);
  }
  result["map waterLabel"] = worstContrast(opaque(map.waterLabel), water);
  result["map lead marks"] = worstContrast(parseColor(`rgba(${map.leadRgb}, 1)`).rgb, land);
  return result;
}

const GRAPHIC_CHECKS = new Set(["map lead marks"]);
const AAA_OUTSIDE_CROSSOVER = new Set(["ink on anything", "ink-dim at rest", "sample tag (raised on ink)"]);

function inCrossover(t: number): boolean {
  return Math.abs(t - INK_FLIP) < CROSSOVER_HALF_WIDTH;
}

interface Shortfall {
  check: string;
  t: number;
  accent: string;
  ratio: number;
  needed: number;
}

function audit(samples: number[], accents: Array<[name: string, accent: AccentInput]>): Shortfall[] {
  const shortfalls: Shortfall[] = [];
  for (const [name, accent] of accents) {
    for (const t of samples) {
      const measured = measure(buildTheme({ t, accent }));
      for (const check in measured) {
        const needed = GRAPHIC_CHECKS.has(check)
          ? GRAPHIC
          : AAA_OUTSIDE_CROSSOVER.has(check) && !inCrossover(t)
            ? AAA
            : AA;
        if (measured[check] < needed) shortfalls.push({ check, t, accent: name, ratio: measured[check], needed });
      }
    }
  }
  return shortfalls;
}

function report(shortfalls: Shortfall[]): string {
  const worstByCheck = new Map<string, Shortfall>();
  for (const shortfall of shortfalls) {
    const known = worstByCheck.get(shortfall.check);
    if (!known || shortfall.ratio / shortfall.needed < known.ratio / known.needed) {
      worstByCheck.set(shortfall.check, shortfall);
    }
  }
  return [...worstByCheck.values()]
    .map((s) => `${s.check}: ${s.ratio.toFixed(2)}:1 < ${s.needed}:1 at t=${s.t} (${s.accent})`)
    .join("\n");
}

describe("solar theme: contrast along the whole day", () => {
  it("keeps every text role at WCAG AA or better at every t, and body text at AAA outside the dusk crossover", () => {
    const shortfalls = audit(FINE_T, [["neutral", NEUTRAL_ACCENT]]);
    assert.equal(shortfalls.length, 0, report(shortfalls));
  });

  it("holds for every flavor accent", () => {
    const accents = FLAVORS.map((flavor): [string, AccentInput] => [flavor.name, flavorAccent(flavor)]);
    const shortfalls = audit(COARSE_T, accents);
    assert.equal(shortfalls.length, 0, report(shortfalls));
  });

  it("reaches AAA for body text over all but a narrow band at dusk", () => {
    // The band is where black and white ink are both near their floor: 4.58:1 is the most
    // any text color can reach on a surface of that luminance.
    assert.ok(CROSSOVER_HALF_WIDTH <= 0.04);
    for (const t of [INK_FLIP - CROSSOVER_HALF_WIDTH, INK_FLIP + CROSSOVER_HALF_WIDTH]) {
      const measured = measure(buildTheme({ t }));
      assert.ok(measured["ink on anything"] >= AAA, `ink at t=${t}: ${measured["ink on anything"].toFixed(2)}`);
    }
  });

  it("is at its floor, not below it, exactly at the ink flip", () => {
    const floor = (EQUAL_CONTRAST_LUMINANCE + 0.05) / 0.05;
    assert.ok(Math.abs(floor - 1.05 / (EQUAL_CONTRAST_LUMINANCE + 0.05)) < 1e-9, "black and white tie");
    assert.ok(floor > AA);
    for (const t of [INK_FLIP - 1e-6, INK_FLIP]) {
      const theme = buildTheme({ t });
      for (const name of ["--bg", "--surface", "--raised", "--sunk"]) {
        const y = luminance(opaque(theme.vars[name]));
        assert.ok(Math.abs(y - EQUAL_CONTRAST_LUMINANCE) < 0.004, `${name} at t=${t}: ${y}`);
      }
      for (const area of AREAS) {
        const y = luminance(opaque(theme.map[area]));
        assert.ok(Math.abs(y - EQUAL_CONTRAST_LUMINANCE) < 0.004, `${area} at t=${t}: ${y}`);
      }
      assert.equal(parseColor(theme.vars["--glass"]).alpha, 1, "glass is opaque at the flip");
    }
  });
});

describe("solar theme: no flips, no flashes", () => {
  const INK_VARS = new Set([
    "--ink",
    "--ink-dim",
    "--ink-faint",
    "--ink-ghost",
    "--sign",
    "--accent-ink",
    "--stock-in-ink",
    "--stock-low-ink",
    "--stock-out-ink",
    "--stock-none-ink",
    "--amber-ink",
    "--lead-line",
    "--lead-dot",
    "--lead-strong",
    ...Array.from({ length: 7 }, (_, i) => `--tier-${i + 1}-ink`),
  ]);
  const INK_MAP_KEYS = new Set([
    "focusLabel",
    "hoodLabel",
    "parkLabel",
    "streetLabel",
    "streetLabelMinor",
    "waterLabel",
    "leadRgb",
    "leadLabel",
    "leadHover",
  ]);

  /** A color as premultiplied channels, so a fully transparent tint has no hue to jump. */
  function premultiplied(value: string): number[] | null {
    try {
      const paint = parseColor(value);
      return [...paint.rgb.map((c) => c * paint.alpha), paint.alpha * 255];
    } catch {
      return null;
    }
  }

  function flatten(theme: SolarTheme): Map<string, { value: string; ink: boolean }> {
    const entries = new Map<string, { value: string; ink: boolean }>();
    for (const name in theme.vars) entries.set(name, { value: theme.vars[name], ink: INK_VARS.has(name) });
    const { streets, ...flat } = theme.map;
    for (const [key, value] of Object.entries(flat)) {
      if (typeof value === "number") {
        entries.set("map." + key, { value: String(value), ink: false });
      } else {
        const css = /^\d+, \d+, \d+$/.test(value) ? `rgba(${value}, 1)` : value;
        entries.set("map." + key, { value: css, ink: INK_MAP_KEYS.has(key) });
      }
    }
    for (const [cls, street] of Object.entries(streets)) {
      entries.set(`map.streets.${cls}.core`, { value: `rgba(${street.rgb}, ${street.alpha})`, ink: false });
      entries.set(`map.streets.${cls}.casing`, {
        value: `rgba(${street.casingRgb}, ${street.casingAlpha})`,
        ink: false,
      });
      entries.set(`map.streets.${cls}.extra`, { value: String(street.casingExtra), ink: false });
    }
    return entries;
  }

  const STEP = 0.001;
  /** 8-bit levels a channel may move per 0.001 of t: the whole dusk in about 250 steps. */
  const MAX_COLOR_STEP = 5;
  /**
   * Solved inks ride the edge of the sRGB gamut, where one channel can move
   * faster than the color looks, and inside the dusk crossover they run to
   * pure white or black ahead of the flip.
   */
  const MAX_INK_STEP = 24;
  const MAX_INK_STEP_IN_CROSSOVER = 56;
  const MAX_NUMBER_STEP = 0.03;
  const MAX_WIDTH_STEP = 0.1;

  it("moves every color and every strength continuously in t", () => {
    const jumps: string[] = [];
    for (const [name, accent] of [
      ["neutral", NEUTRAL_ACCENT],
      ["Cool Mint", flavorAccent(FLAVORS[0])],
      ["Original", flavorAccent(FLAVORS[5])],
    ] as Array<[string, AccentInput]>) {
      let previous = flatten(buildTheme({ t: 0, accent }));
      for (let i = 1; i <= 1000; i++) {
        const t = i * STEP;
        const current = flatten(buildTheme({ t, accent }));
        const crossesFlip = t - STEP < INK_FLIP && t >= INK_FLIP;
        for (const [key, now] of current) {
          const before = previous.get(key);
          assert.ok(before, `${key} appears at t=${t}`);
          if (now.ink && crossesFlip) continue;
          const a = premultiplied(before.value);
          const b = premultiplied(now.value);
          if (a && b) {
            const moved = Math.max(...a.map((channel, index) => Math.abs(channel - b[index])));
            const allowed = !now.ink
              ? MAX_COLOR_STEP
              : inCrossover(t) || inCrossover(t - STEP)
                ? MAX_INK_STEP_IN_CROSSOVER
                : MAX_INK_STEP;
            if (moved > allowed) {
              jumps.push(`${key} moved ${moved.toFixed(1)} levels at t=${t.toFixed(3)} (${name})`);
            }
          } else if (/^-?[\d.]+%?$/.test(now.value) && /^-?[\d.]+%?$/.test(before.value)) {
            const scale = now.value.endsWith("%") ? 100 : 1;
            const moved = Math.abs(parseFloat(now.value) - parseFloat(before.value)) / scale;
            if (key !== "--t" && moved > (key.endsWith(".extra") ? MAX_WIDTH_STEP : MAX_NUMBER_STEP)) {
              jumps.push(`${key} moved ${moved.toFixed(3)} at t=${t.toFixed(3)} (${name})`);
            }
          }
        }
        previous = current;
      }
    }
    assert.deepEqual(jumps.slice(0, 12), []);
  });

  it("turns the ink over exactly once, at the equal-contrast point", () => {
    const samples = [
      ...new Set([...range(0, 1, 0.0005), ...range(INK_FLIP - 0.001, INK_FLIP + 0.001, 0.00001)]),
    ].sort((a, b) => a - b);
    let flips = 0;
    let previous = buildTheme({ t: 0 }).polarity;
    assert.equal(previous, "night");
    for (const t of samples) {
      const theme = buildTheme({ t });
      if (theme.polarity !== previous) {
        flips++;
        assert.ok(Math.abs(theme.t - INK_FLIP) <= 1e-5, `flip at t=${theme.t}`);
      }
      previous = theme.polarity;
    }
    assert.equal(flips, 1);
    assert.equal(previous, "day");
  });

  it("darkens ink and lightens surfaces steadily from night to day", () => {
    let previous = luminance(opaque(buildTheme({ t: 0 }).vars["--surface"]));
    for (const t of range(0.01, 1, 0.01)) {
      const y = luminance(opaque(buildTheme({ t }).vars["--surface"]));
      assert.ok(y >= previous - 0.004, `surface dims at t=${t}`);
      previous = y;
    }
    assert.ok(luminance(opaque(buildTheme({ t: 0 }).vars["--surface"])) < 0.02, "midnight is dark");
    assert.ok(luminance(opaque(buildTheme({ t: 1 }).vars["--surface"])) > 0.85, "midday is light");
  });

  it("emits the same set of properties at every t, with nothing malformed", () => {
    const keys = Object.keys(buildTheme({ t: 0 }).vars).sort();
    for (const t of [0, 0.1, 0.25, INK_FLIP - 1e-6, INK_FLIP, 0.5, 0.75, 1]) {
      const theme = buildTheme({ t });
      assert.deepEqual(Object.keys(theme.vars).sort(), keys, `t=${t}`);
      const cssText = themeToCss(theme);
      assert.doesNotMatch(cssText, /NaN|undefined|Infinity/, `t=${t}`);
      assert.match(theme.themeColor, /^#[0-9a-f]{6}$/);
    }
    assert.match(themeToCss(buildTheme({ t: 1 })), /^:root\{color-scheme:light;/);
    assert.match(themeToCss(buildTheme({ t: 0 })), /^:root\{color-scheme:dark;/);
  });

  it("clamps t and is a pure function of its input", () => {
    assert.deepEqual(buildTheme({ t: -3 }).vars, buildTheme({ t: 0 }).vars);
    assert.deepEqual(buildTheme({ t: 7 }).vars, buildTheme({ t: 1 }).vars);
    assert.deepEqual(buildTheme({ t: 0.42 }), buildTheme({ t: 0.42 }));
  });

  it("turns the neon on only after the sun is low", () => {
    assert.equal(buildTheme({ t: 1 }).vars["--halo"], "0");
    assert.equal(buildTheme({ t: 1 }).vars["--sign-glow"], "none");
    assert.equal(buildTheme({ t: 0 }).vars["--halo"], "1");
    assert.notEqual(buildTheme({ t: 0 }).vars["--sign-glow"], "none");
    assert.equal(buildTheme({ t: 1 }).vars["--radar-opacity"], "0");
  });
});

describe("solar theme: flavor harmony", () => {
  it("tints the accent with the flavor at every phase", () => {
    const mint = flavorAccent(FLAVORS[0]);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const neutral = buildTheme({ t });
      const flavored = buildTheme({ t, accent: mint });
      assert.notEqual(flavored.vars["--accent"], neutral.vars["--accent"], `t=${t}`);
      assert.equal(flavored.vars["--surface"], neutral.vars["--surface"], "surfaces do not depend on the flavor");
    }
  });

  it("gives every tin lettering that reads on its own color", () => {
    for (const flavor of [...FLAVORS, NEUTRAL_THEME]) {
      const ratio = contrast(opaque(flavorMarkInk(flavor)), opaque(flavor.color.toLowerCase()));
      assert.ok(ratio >= AA, `${flavor.name}: ${ratio.toFixed(2)}:1`);
    }
  });
});

describe("stylesheet stays on the solar tokens", () => {
  const stylesheet = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");

  function rule(selector: string): string {
    const start = stylesheet.indexOf(`\n${selector} {`);
    assert.ok(start >= 0, `${selector} rule exists`);
    return stylesheet.slice(start, stylesheet.indexOf("\n}", start));
  }

  function peak(block: string, token: string): number {
    const matches = [...block.matchAll(new RegExp(`var\\(${token}\\) ([\\d.]+)%`, "g"))];
    assert.ok(matches.length > 0, `${token} is used`);
    return Math.max(...matches.map((match) => Number(match[1]))) / 100;
  }

  it("keeps the atmosphere layers within the strengths the text solver budgets for", () => {
    assert.ok(peak(rule(".aura"), "--accent") <= AURA_ACCENT);
    assert.ok(peak(rule(".aura"), "--gate") <= AURA_GATE);
    assert.ok(peak(rule(".fog"), "--fog-color") <= FOG_PEAK);
    assert.ok(peak(rule(".radar-sweep"), "--accent") <= RADAR_PEAK);
    assert.match(rule(".aura"), /opacity: var\(--aura-opacity\)/);
    assert.match(rule(".fog"), /opacity: var\(--fog-opacity\)/);
    assert.match(rule(".radar-sweep"), /opacity: var\(--radar-opacity\)/);
  });

  it("has no light-only or dark-only theme block", () => {
    assert.doesNotMatch(stylesheet, /prefers-color-scheme/);
    assert.doesNotMatch(stylesheet, /\.dark\b|\[data-theme/);
  });

  it("uses no fixed Tailwind palette colors or opacity-dimmed text in components", () => {
    const palette =
      /\b(?:text|bg|border|ring|outline|fill|stroke|from|via|to|shadow|divide|placeholder|decoration)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/;
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.name.endsWith(".tsx")) {
          readFileSync(path, "utf8")
            .split("\n")
            .forEach((line, index) => {
              if (palette.test(line) || /\bopacity-\d+\b/.test(line)) {
                offenders.push(`${path.slice(ROOT.length + 1)}:${index + 1}: ${line.trim()}`);
              }
            });
        }
      }
    };
    walk(join(ROOT, "src/components"));
    walk(join(ROOT, "src/app"));
    assert.deepEqual(offenders, []);
  });
});
