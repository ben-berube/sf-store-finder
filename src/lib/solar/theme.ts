/**
 * The solar theme: every color in the interface as a function of t, from
 * 0 (Neon Fog, deep night) to 1 (Sunlit, full day).
 *
 * How readability survives a continuous day-to-night gradient
 * -----------------------------------------------------------
 * A surface that travels from near-white to near-black must pass through
 * mid-tones, and no single ink reads well on all of them. Black and white
 * text are equally legible, at 4.58:1, on exactly one luminance: 0.1791.
 * Lighter than that, dark ink wins; darker, light ink wins.
 *
 * So every surface that carries text is steered through that luminance at the
 * same moment, `INK_FLIP`, just after sunset when the street lamps come on.
 * Text ink switches polarity there, once, at the only point where the switch
 * costs no contrast. Translucent tints and the glass panels fade to nothing /
 * fully opaque around that moment so they cannot pull a backdrop to the wrong
 * side. Everything that is not text ink is continuous in t.
 *
 * Ink colors are not looked up; they are solved. Each frame the engine works
 * out the least favorable backdrop a token can land on and moves the ink along
 * its lightness axis until the required contrast holds.
 *
 * Dependency-free: bundled into the pre-paint boot script.
 */

import {
  BLACK,
  WHITE,
  clamp01,
  labToRgb,
  luminance,
  mixLab,
  over,
  parseHex,
  quantize,
  rgbToLab,
  shiftLightness,
  toHex,
  toRgba,
  toTriplet,
  type Lab,
  type Rgb,
} from "./color";

/** Luminance at which black and white text have the same contrast (4.58:1). */
export const EQUAL_CONTRAST_LUMINANCE = Math.sqrt(1.05 * 0.05) - 0.05;

/** The t at which text ink changes polarity. Elevation about -1.5 degrees: just after sunset. */
export const INK_FLIP = 0.36;

/** Half-width of the band around `INK_FLIP` in which surfaces cross the mid-tones. */
export const FLIP_RAMP = 0.025;

/**
 * Half-width of the band in which AAA (7:1) is physically out of reach,
 * because the surfaces are mid-tones. AA (4.5:1) holds inside it.
 */
export const CROSSOVER_HALF_WIDTH = 0.04;

const N = 0;
const B = 0.25;
const D1 = INK_FLIP - FLIP_RAMP;
const F = INK_FLIP;
const D2 = INK_FLIP + FLIP_RAMP;
const G = 0.5;
const A = 0.75;
const S = 1;

const RAD = Math.PI / 180;

// ── Tracks ──────────────────────────────────────────────────────────────────

type ColorKey = readonly [at: number, color: string | Rgb, alpha?: number];

interface ColorTrack {
  at: number[];
  lab: Lab[];
  alpha: number[];
}

function colors(...keys: ColorKey[]): ColorTrack {
  const track: ColorTrack = { at: [], lab: [], alpha: [] };
  for (const key of keys) {
    track.at.push(key[0]);
    track.lab.push(rgbToLab(typeof key[1] === "string" ? parseHex(key[1]) : key[1]));
    track.alpha.push(key[2] === undefined ? 1 : key[2]);
  }
  return track;
}

type ScalarTrack = ReadonlyArray<readonly [at: number, value: number]>;

/** Index of the segment containing t, and the position inside it. */
function locate(at: readonly number[], t: number): [index: number, weight: number] {
  const last = at.length - 1;
  if (t <= at[0]) return [0, 0];
  if (t >= at[last]) return [last - 1 < 0 ? 0 : last - 1, last === 0 ? 0 : 1];
  let i = 0;
  while (t > at[i + 1]) i++;
  return [i, (t - at[i]) / (at[i + 1] - at[i])];
}

function labAt(track: ColorTrack, t: number): Lab {
  if (track.at.length === 1) return track.lab[0];
  const [i, w] = locate(track.at, t);
  return mixLab(track.lab[i], track.lab[i + 1], w);
}

function alphaAt(track: ColorTrack, t: number): number {
  if (track.at.length === 1) return track.alpha[0];
  const [i, w] = locate(track.at, t);
  return track.alpha[i] + (track.alpha[i + 1] - track.alpha[i]) * w;
}

function scalarAt(track: ScalarTrack, t: number): number {
  const last = track.length - 1;
  if (t <= track[0][0]) return track[0][1];
  if (t >= track[last][0]) return track[last][1];
  let i = 0;
  while (t > track[i + 1][0]) i++;
  const w = (t - track[i][0]) / (track[i + 1][0] - track[i][0]);
  return track[i][1] + (track[i + 1][1] - track[i][1]) * w;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const x = clamp01((value - edge0) / (edge1 - edge0));
  return x * x * (3 - 2 * x);
}

/** A color of the given OKLCH chroma and hue whose WCAG luminance is exactly `target`. */
function pinned(target: number, chroma: number, hue: number): Rgb {
  const a = chroma * Math.cos(hue * RAD);
  const b = chroma * Math.sin(hue * RAD);
  let low = 0;
  let high = 1;
  for (let i = 0; i < 32; i++) {
    const mid = (low + high) / 2;
    if (luminance(labToRgb([mid, a, b])) < target) low = mid;
    else high = mid;
  }
  return labToRgb([(low + high) / 2, a, b]);
}

const round3 = (value: number) => Math.round(value * 1000) / 1000;

// ── Surfaces ────────────────────────────────────────────────────────────────
//
// Night anchors come from the Neon Fog design (obsidian), day anchors from the
// Sunlit design (porcelain). Between them: indigo blue hour, violet dusk, the
// mauve lamplight pinch, rose-clay sunset, apricot golden hour, cream afternoon.

const Y_STAR = EQUAL_CONTRAST_LUMINANCE;

const BG = colors(
  [N, "#05060a"],
  [B, "#0b1024"],
  [D1, pinned(0.072, 0.05, 296)],
  [F, pinned(Y_STAR, 0.04, 345)],
  [D2, pinned(0.335, 0.052, 42)],
  [G, "#ecc79e"],
  [A, "#f4e7d3"],
  [S, "#f5f2ec"]
);

const SURFACE = colors(
  [N, "#0b0d14"],
  [B, "#131931"],
  [D1, pinned(0.08, 0.05, 298)],
  [F, pinned(Y_STAR, 0.04, 350)],
  [D2, pinned(0.36, 0.05, 46)],
  [G, "#f5dbb9"],
  [A, "#faf0e0"],
  [S, "#fbfaf6"]
);

const RAISED = colors(
  [N, "#141722"],
  [B, "#1c2340"],
  [D1, pinned(0.09, 0.048, 300)],
  [F, pinned(Y_STAR, 0.038, 355)],
  [D2, pinned(0.39, 0.046, 50)],
  [G, "#fbe8cd"],
  [A, "#fef7ea"],
  [S, "#ffffff"]
);

const SUNK = colors(
  [N, "#07080d"],
  [B, "#0d1227"],
  [D1, pinned(0.066, 0.05, 294)],
  [F, pinned(Y_STAR, 0.04, 340)],
  [D2, pinned(0.325, 0.054, 40)],
  [G, "#e9c69b"],
  [A, "#f2e5d1"],
  [S, "#efebe3"]
);

const GLASS_ALPHA: ScalarTrack = [
  [N, 0.9],
  [B, 0.9],
  [G, 0.92],
  [S, 0.9],
];

/**
 * Glass blurs whatever the map has under it: labels, beacons, neon halos.
 * Text on glass is solved as if up to this much pure white (at night) or
 * black (by day) were mixed into the map behind the panel.
 */
export const GLASS_CLUTTER = 0.4;

// ── Ink ─────────────────────────────────────────────────────────────────────

const INK_DAY = colors([F, "#000000"], [D2, "#120b07"], [G, "#24150a"], [A, "#1c1712"], [S, "#171614"]);
const INK_NIGHT = colors([N, "#f4f6fb"], [B, "#eef1fc"], [D1, "#ffffff"], [F, "#ffffff"]);

const DIM_DAY = colors([F, "#000000"], [D2, "#2b1d16"], [G, "#5b4632"], [A, "#5a5145"], [S, "#55524b"]);
const DIM_NIGHT = colors([N, "#a9b0c2"], [B, "#b3bbd8"], [D1, "#f1eff8"], [F, "#ffffff"]);

const FAINT_DAY = colors([F, "#000000"], [D2, "#4a372c"], [G, "#876a4d"], [A, "#8a7d6a"], [S, "#8b867c"]);
const FAINT_NIGHT = colors([N, "#6f768b"], [B, "#7c86ad"], [D1, "#d8d4e6"], [F, "#ffffff"]);

const GHOST_DAY = colors([F, "#3a2a30"], [G, "#b79a7a"], [S, "#b9b4a9"]);
const GHOST_NIGHT = colors([N, "#474d5e"], [B, "#515a80"], [F, "#b5a9b8"]);

/** Tint laid over a surface on hover and press: darkens by day, lightens by night. */
const WASH_INK_DAY: Rgb = parseHex("#1a1410");
const WASH_INK_NIGHT: Rgb = WHITE;

// ── Lines, depth and light ──────────────────────────────────────────────────

const LINE = colors(
  [N, "#ffffff", 0.08],
  [B, "#aab9ff", 0.09],
  [D1, "#0c081e", 0.26],
  [F, "#190a19", 0.2],
  [D2, "#280f0a", 0.18],
  [G, "#46260a", 0.14],
  [A, "#281c0c", 0.1],
  [S, "#171614", 0.09]
);

const LINE_STRONG = colors(
  [N, "#ffffff", 0.15],
  [B, "#aab9ff", 0.17],
  [D1, "#0c081e", 0.4],
  [F, "#190a19", 0.34],
  [D2, "#280f0a", 0.3],
  [G, "#46260a", 0.25],
  [A, "#281c0c", 0.19],
  [S, "#171614", 0.17]
);

const SCRIM = colors(
  [N, "#020306", 0.62],
  [B, "#060818", 0.58],
  [F, "#1e1423", 0.5],
  [G, "#46280f", 0.34],
  [S, "#282219", 0.28]
);

const SHADOW = colors(
  [N, "#000000", 0.85],
  [B, "#03040c", 0.7],
  [F, "#1a0f1c", 0.42],
  [G, "#5a3210", 0.24],
  [A, "#4a3414", 0.17],
  [S, "#3b3222", 0.14]
);

/** How far shadows reach: longest at golden hour. */
const SHADOW_REACH: ScalarTrack = [
  [N, 1],
  [F, 1.1],
  [G, 1.3],
  [A, 1.12],
  [S, 1],
];

/** Top-edge highlight on glass: bright porcelain rim by day, a faint glint at night. */
const EDGE: ScalarTrack = [
  [N, 0.07],
  [B, 0.08],
  [F, 0.18],
  [G, 0.55],
  [A, 0.75],
  [S, 0.85],
];

const RIM: ScalarTrack = [
  [N, 0.45],
  [B, 0.4],
  [F, 0.2],
  [G, 0.06],
  [S, 0.04],
];

/** Neon intensity: off in daylight, warming up through golden hour, full at night. */
const HALO: ScalarTrack = [
  [N, 1],
  [B, 0.88],
  [F, 0.5],
  [G, 0.16],
  [0.64, 0],
  [S, 0],
];

// ── Semantic colors: day (Sunlit) and night (Neon Fog) ends ─────────────────

interface Duo {
  day: Lab;
  night: Lab;
}

function duo(day: string, night: string): Duo {
  return { day: rgbToLab(parseHex(day)), night: rgbToLab(parseHex(night)) };
}

const STOCK = {
  in: duo("#2c9a5b", "#33f5a5"),
  low: duo("#d9971a", "#ffb627"),
  out: duo("#c4503c", "#ff4d6a"),
  none: duo("#8b867c", "#8a93a8"),
};

const AMBER = duo("#c98a1e", "#ffb24a");
const GATE = duo("#dd4a1f", "#ff5a2a");
const PINK = duo("#c2417a", "#ff4d8d");
const CYAN = duo("#1f8fa8", "#5ee6ff");
const USER = duo("#1f6fe0", "#4da3ff");

/** Cheapest to priciest. */
const TIERS: Duo[] = [
  duo("#1f9d63", "#3cf5a6"),
  duo("#4f9f2e", "#8ef06a"),
  duo("#8f9a14", "#d6ea4b"),
  duo("#c98d10", "#ffc738"),
  duo("#d9731a", "#ff9c33"),
  duo("#d4532a", "#ff6e40"),
  duo("#cc2f55", "#ff4073"),
];

export interface AccentInput {
  /** The flavor's own color: used in daylight. */
  day: Lab;
  /** Its luminous variant: used at night. */
  night: Lab;
}

/** International Orange by day, sodium-lamp amber by night. */
export const NEUTRAL_ACCENT: AccentInput = duo("#dd4a1f", "#ffb24a");

export function accentFromHex(day: string, night: string): AccentInput {
  return duo(day, night);
}

const ON_ACCENT_BASE = rgbToLab(parseHex("#0a0b10"));

// ── Atmosphere ──────────────────────────────────────────────────────────────

// Veils lie over the map, under its labels. A veil must never carry a backdrop
// across the equal-contrast luminance, so the two opaque-ish ones (sun glow,
// vignette) pass through that luminance themselves at the flip, and the ones
// that only lighten (fog, flavor aura, radar sweep) fade out around it.

const SUN_GLOW = colors(
  [N, "#5a60c8", 0],
  [B, "#6f6ad8", 0.12],
  [D1, pinned(0.14, 0.1, 335), 0.2],
  [F, pinned(Y_STAR + 0.004, 0.06, 28), 0.24],
  [D2, pinned(0.42, 0.13, 48), 0.42],
  [G, "#ffb056", 0.5],
  [A, "#ffe2ad", 0.36],
  [S, "#fff6e0", 0.3]
);

const FOG = colors([N, "#becdeb"], [B, "#aab4f0"], [F, "#e8b8c8"], [G, "#ffe0c0"], [S, "#ffffff"]);

const FOG_OPACITY: ScalarTrack = [
  [N, 0.55],
  [B, 0.7],
  [F, 0.8],
  [G, 0.9],
  [S, 0.6],
];

const VIGNETTE = colors(
  [N, "#030408", 0.72],
  [B, "#080a1e", 0.6],
  [D1, pinned(0.05, 0.05, 290), 0.4],
  [F, pinned(Y_STAR + 0.003, 0.03, 320), 0.26],
  [D2, pinned(0.3, 0.06, 40), 0.22],
  [G, "#783c14", 0.14],
  [S, "#786446", 0.06]
);

/** White map labels reach 7.1:1 on anything darker than this. */
const NIGHT_MAP_CEILING = 1.05 / 7.1 - 0.05;

/**
 * Peak strengths of the atmosphere layers in globals.css (`.aura`, `.fog`,
 * `.radar-sweep`). The text solver budgets for them, and a unit test checks
 * that the stylesheet has not drifted above these.
 */
export const AURA_ACCENT = 0.26;
export const AURA_GATE = 0.1;
/** Three drifting fog banks of at most 7.5% each; they only overlap at their thin edges. */
export const FOG_PEAK = 0.1;
export const RADAR_PEAK = 0.14;

const AURA: ScalarTrack = [
  [N, 1],
  [B, 0.8],
  [F, 0.3],
  [G, 0.1],
  [A, 0],
  [S, 0],
];

const RADAR: ScalarTrack = [
  [N, 1],
  [B, 0.7],
  [F, 0.2],
  [G, 0],
  [S, 0],
];

const SKY_TOP = colors(
  [N, "#070914"],
  [B, "#1b2466"],
  [F, "#5b4a8a"],
  [G, "#f08a4b"],
  [A, "#8fbfe8"],
  [S, "#6fb4f2"]
);

const SKY_BOTTOM = colors(
  [N, "#141a33"],
  [B, "#4a3f8f"],
  [F, "#e07a5f"],
  [G, "#ffd28a"],
  [A, "#fbe6c2"],
  [S, "#dff0ff"]
);

/** The sun in the dial: where it sits in the little sky, and its color. */
const ORB_Y: ScalarTrack = [
  [N, 128],
  [B, 104],
  [F, 80],
  [G, 62],
  [A, 42],
  [S, 26],
];

const ORB = colors([N, "#ff9a5a"], [F, "#ff8246"], [G, "#ffbe5c"], [A, "#fff0c2"], [S, "#fffbea"]);

/** Sky colors at t, for drawing a day strip without building a whole theme. */
export function skyAt(t: number): { top: string; bottom: string } {
  const at = clamp01(t);
  return {
    top: toHex(quantize(labToRgb(labAt(SKY_TOP, at)))),
    bottom: toHex(quantize(labToRgb(labAt(SKY_BOTTOM, at)))),
  };
}

// ── Map ─────────────────────────────────────────────────────────────────────

// Map areas carry labels, so they cross the equal-contrast luminance at the
// same moment as the interface surfaces.
const WATER_INNER = colors(
  [N, "#081019"],
  [B, "#101a36"],
  [D1, pinned(0.06, 0.055, 282)],
  [F, pinned(Y_STAR, 0.045, 318)],
  [D2, pinned(0.3, 0.05, 32)],
  [G, "#dcb9a6"],
  [A, "#d6dfd9"],
  [S, "#d3e2e6"]
);

const WATER_OUTER = colors(
  [N, "#03050a"],
  [B, "#0a1026"],
  [D1, pinned(0.048, 0.055, 280)],
  [F, pinned(Y_STAR, 0.05, 312)],
  [D2, pinned(0.27, 0.054, 28)],
  [G, "#cfa893"],
  [A, "#cad6d1"],
  [S, "#c7dade"]
);

const LAND = colors(
  [N, "#0b0e17"],
  [B, "#171d36"],
  [D1, pinned(0.084, 0.045, 300)],
  [F, pinned(Y_STAR, 0.036, 352)],
  [D2, pinned(0.365, 0.046, 48)],
  [G, "#f1d4ac"],
  [A, "#f5ecdc"],
  [S, "#f4f1ea"]
);

const PARK_LAND = colors(
  [N, "#0a1513"],
  [B, "#10262e"],
  [D1, pinned(0.074, 0.035, 222)],
  [F, pinned(Y_STAR, 0.03, 150)],
  [D2, pinned(0.33, 0.046, 104)],
  [G, "#d5cf93"],
  [A, "#dfe6c8"],
  [S, "#dce7cf"]
);

const PARKS = colors(
  [N, "#34be82", 0.09],
  [B, "#3caa96", 0.12],
  [F, "#5f7a5a", 0.5],
  [G, "#d0cc8c", 0.8],
  [S, "#dce7cf", 0.95]
);

const SHORELINE = colors(
  [N, "#78dcff", 0.28],
  [B, "#82aaff", 0.3],
  [F, "#281e3c", 0.3],
  [G, "#8c5a3c", 0.35],
  [S, "#566e76", 0.38]
);

/** Glow off the water at night, pale shallows by day. The tighter band is 1.7x this alpha. */
const COAST = colors(
  [N, "#5ee6ff", 0.05],
  [B, "#6e96ff", 0.06],
  [F, "#c8a0c8", 0],
  [G, "#fff0d2", 0.2],
  [S, "#ffffff", 0.2]
);

const GRATICULE = colors(
  [N, "#78a0dc", 0.045],
  [B, "#8296f0", 0.05],
  [F, "#503c5a", 0],
  [G, "#96643c", 0.05],
  [S, "#566e76", 0.06]
);

/** Index contours draw at 1.9x this alpha. */
const CONTOUR = colors(
  [N, "#a0b4dc", 0.055],
  [B, "#96aaf0", 0.05],
  [F, "#1e1428", 0.1],
  [G, "#966432", 0.12],
  [S, "#968264", 0.1]
);

const SEAM = colors(
  [N, "#ffffff", 0.075],
  [B, "#aab9ff", 0.08],
  [F, "#190a19", 0.1],
  [G, "#46260a", 0.09],
  [S, "#171614", 0.07]
);

interface StreetTracks {
  core: ColorTrack;
  casing: ColorTrack;
  extra: ScalarTrack;
}

const STREETS: Record<MapStreetClass, StreetTracks> = {
  local: {
    core: colors([N, "#b0c0e2", 0.17], [B, "#aab9f0", 0.16], [F, "#958597", 0.5], [G, "#fbe9cd", 0.9], [S, "#ffffff", 1]),
    casing: colors([N, "#000000", 0], [B, "#0a0c1e", 0], [F, "#5f4f60", 0.3], [G, "#e2c193", 0.9], [S, "#e5e0d5", 1]),
    extra: [[N, 1.2], [S, 1.2]],
  },
  collector: {
    core: colors([N, "#b6c6e8", 0.26], [B, "#afbef5", 0.25], [F, "#9a8a9c", 0.6], [G, "#fcebd0", 0.95], [S, "#ffffff", 1]),
    casing: colors([N, "#000000", 0], [B, "#0a0c1e", 0], [F, "#5f4f60", 0.34], [G, "#e0be8f", 0.95], [S, "#e3ddd1", 1]),
    extra: [[N, 1.3], [S, 1.3]],
  },
  major: {
    core: colors([N, "#c4d2f0", 0.4], [B, "#b9c8fa", 0.38], [F, "#a898a8", 0.75], [G, "#fdeed6", 1], [S, "#ffffff", 1]),
    casing: colors([N, "#000000", 0], [B, "#0a0c1e", 0], [F, "#5a4a5c", 0.4], [G, "#dcb987", 1], [S, "#ddd7ca", 1]),
    extra: [[N, 1.6], [S, 1.6]],
  },
  highway: {
    core: colors([N, "#ffbe68", 0.62], [B, "#ffc478", 0.6], [F, "#e0a070", 0.85], [G, "#ffe7b5", 1], [S, "#faefd3", 1]),
    casing: colors([N, "#ffb24a", 0.1], [B, "#ffaa5a", 0.12], [F, "#b06a4a", 0.35], [G, "#d9a45f", 1], [S, "#e3d0a2", 1]),
    extra: [[N, 5], [B, 5], [F, 3], [G, 1.8], [S, 1.6]],
  },
  freeway: {
    core: colors([N, "#ff7a40", 0.82], [B, "#ff8250", 0.8], [F, "#e88a5c", 0.9], [G, "#ffd98f", 1], [S, "#f4e3b8", 1]),
    casing: colors([N, "#ff5a2a", 0.13], [B, "#ff643c", 0.15], [F, "#a85a3c", 0.4], [G, "#d39a4d", 1], [S, "#dfc88f", 1]),
    extra: [[N, 7], [B, 6], [F, 3.5], [G, 2], [S, 2]],
  },
};

// Label tints are starting points: the solver moves each one only as far as its contrast floor needs.
const HOOD_LABEL_TINT = colors([N, "#8791ad"], [B, "#8f9ac4"], [G, "#6b4a2e"], [S, "#5c5850"]);
const PARK_LABEL_TINT = colors([N, "#7ed6aa"], [B, "#82d2be"], [G, "#4a5a1e"], [S, "#5e7f4f"]);
const WATER_LABEL_TINT = colors([N, "#82beeb"], [B, "#96aaff"], [G, "#6e4632"], [S, "#486874"]);
const LEAD_TINT = colors([N, "#aab8d6"], [B, "#aab4e6"], [G, "#50301a"], [S, "#3a3833"]);

const LEAD_FILL_ALPHA: ScalarTrack = [
  [N, 0.5],
  [B, 0.55],
  [G, 0.9],
  [S, 0.94],
];

export type MapStreetClass = "local" | "collector" | "major" | "highway" | "freeway";

export interface MapStreet {
  /** "r, g, b" */
  rgb: string;
  alpha: number;
  casingRgb: string;
  casingAlpha: number;
  /** Extra width of the casing or glow, in CSS pixels. */
  casingExtra: number;
}

/** Everything the canvas map needs to paint one frame. */
export interface MapPalette {
  waterInner: string;
  waterOuter: string;
  graticule: string;
  coastWide: string;
  coastTight: string;
  land: string;
  parkLand: string;
  parks: string;
  contourRgb: string;
  contourAlpha: number;
  shoreline: string;
  seamRgb: string;
  seamAlpha: number;
  streets: Record<MapStreetClass, MapStreet>;
  accent: string;
  /** Fill of the neighborhood in focus. */
  focusFill: string;
  /** Label of the neighborhood in focus: the accent, solved against land. */
  focusLabel: string;
  hoodLabel: string;
  parkLabel: string;
  streetLabel: string;
  streetLabelMinor: string;
  waterLabel: string;
  landHalo: string;
  parkHalo: string;
  waterHalo: string;
  /** "r, g, b" of unverified-lead marks, solved against land. */
  leadRgb: string;
  leadFill: string;
  leadLabel: string;
  leadHover: string;
}

// ── Solver ──────────────────────────────────────────────────────────────────

interface Paint {
  rgb: Rgb;
  alpha: number;
}

type Constraint = readonly [worstLuminance: number, ratio: number];

function worst(day: boolean, backdrops: readonly Rgb[]): number {
  let value = day ? 1 : 0;
  for (const backdrop of backdrops) {
    const y = luminance(backdrop);
    if (day ? y < value : y > value) value = y;
  }
  return value;
}

/**
 * Moves `ideal` toward black (day) or white (night) until every constraint
 * holds, or returns pure black or white when none can.
 */
function solve(ideal: Lab, day: boolean, constraints: readonly Constraint[]): Rgb {
  if (day) {
    let bound = 1;
    for (const [backdrop, ratio] of constraints) bound = Math.min(bound, (backdrop + 0.05) / ratio - 0.05);
    if (bound <= 0) return BLACK;
    return shiftLightness(ideal, "darker", (y) => y <= bound);
  }
  let bound = 0;
  for (const [backdrop, ratio] of constraints) bound = Math.max(bound, ratio * (backdrop + 0.05) - 0.05);
  if (bound >= 1) return WHITE;
  return shiftLightness(ideal, "lighter", (y) => y >= bound);
}


function screen(top: Rgb, alpha: number, bottom: Rgb): Rgb {
  return [
    1 - (1 - bottom[0]) * (1 - top[0] * alpha),
    1 - (1 - bottom[1]) * (1 - top[1] * alpha),
    1 - (1 - bottom[2]) * (1 - top[2] * alpha),
  ];
}

// ── Build ───────────────────────────────────────────────────────────────────

export interface SunVector {
  /** East is positive. Length is cos(elevation): 0 overhead, 1 at the horizon. */
  x: number;
  /** South is positive (down on a north-up map). */
  y: number;
}

export interface ThemeInput {
  t: number;
  accent?: AccentInput;
  sun?: SunVector;
}

export interface SolarTheme {
  t: number;
  /** "day" means dark ink on light surfaces. */
  polarity: "day" | "night";
  /** CSS custom properties, ready for `style.setProperty`. */
  vars: Record<string, string>;
  map: MapPalette;
  /** Browser chrome color. */
  themeColor: string;
}

const NOON_SUN: SunVector = { x: 0, y: 0.5 };

function paint(track: ColorTrack, t: number, scale = 1): Paint {
  return { rgb: quantize(labToRgb(labAt(track, t))), alpha: round3(alphaAt(track, t) * scale) };
}

function css(value: Paint): string {
  return toRgba(value.rgb, value.alpha);
}

function px(value: number): string {
  return Math.round(value * 100) / 100 + "px";
}

export function buildTheme(input: ThemeInput): SolarTheme {
  const t = clamp01(input.t);
  const accentInput = input.accent ?? NEUTRAL_ACCENT;
  const sun = input.sun ?? NOON_SUN;
  const day = t >= INK_FLIP;
  const distance = Math.abs(t - INK_FLIP);
  const tintPinch = smoothstep(0.02, 0.1, distance);
  const glassPinch = smoothstep(0.03, 0.14, distance);
  const night = 1 - smoothstep(0.28, 0.62, t);
  const halo = scalarAt(HALO, t);

  const pick = (pair: Duo | AccentInput): Lab => mixLab(pair.day, pair.night, night);
  const solid = (track: ColorTrack): Rgb => quantize(labToRgb(labAt(track, t)));

  // Surfaces
  const bg = solid(BG);
  const surface = solid(SURFACE);
  const raised = solid(RAISED);
  const sunk = solid(SUNK);
  const glassAlpha = round3(1 - (1 - scalarAt(GLASS_ALPHA, t)) * glassPinch);

  // Graphic colors
  const accentLab = pick(accentInput);
  const accent = quantize(labToRgb(accentLab));
  const stock = {
    in: quantize(labToRgb(pick(STOCK.in))),
    low: quantize(labToRgb(pick(STOCK.low))),
    out: quantize(labToRgb(pick(STOCK.out))),
    none: quantize(labToRgb(pick(STOCK.none))),
  };
  const amber = quantize(labToRgb(pick(AMBER)));
  const gate = quantize(labToRgb(pick(GATE)));

  // Map areas
  const land = solid(LAND);
  const parkLand = solid(PARK_LAND);
  const waterInner = solid(WATER_INNER);
  const waterOuter = solid(WATER_OUTER);

  // Atmosphere that can sit between the map and a glass panel
  const sunGlow = paint(SUN_GLOW, t);
  const vignette = paint(VIGNETTE, t);
  const fog = solid(FOG);
  const fogOpacity = scalarAt(FOG_OPACITY, t) * tintPinch;
  const auraNominal = scalarAt(AURA, t) * tintPinch;
  const radarNominal = scalarAt(RADAR, t) * tintPinch;
  const focusNominal = 0.13 * tintPinch;

  /** Per channel, the darkest (by day) or lightest (at night) of some colors. */
  const extreme = (candidates: readonly Rgb[]): Rgb => {
    const pick = day ? Math.min : Math.max;
    let [r, g, b] = candidates[0];
    for (let i = 1; i < candidates.length; i++) {
      r = pick(r, candidates[i][0]);
      g = pick(g, candidates[i][1]);
      b = pick(b, candidates[i][2]);
    }
    return [r, g, b];
  };

  /**
   * A color at least as hard to read on as anything a map area can look like
   * under any mix of the veils: no channel is ever darker (by day) or lighter
   * (at night) than this. `light` scales the accent-colored layers.
   *
   * A veil's strength varies across the screen, and every blend is linear in
   * it, so each channel is at its extreme with every veil either absent or at
   * full strength. The veils are listed bottom to top.
   */
  const veiled = (area: Rgb, light: number): Rgb => {
    const veils: Array<(color: Rgb) => Rgb> = [
      (color) => over(accent, focusNominal * light, color),
      (color) => over(sunGlow.rgb, sunGlow.alpha, color),
      (color) => screen(accent, AURA_ACCENT * auraNominal * light, color),
      (color) => screen(gate, AURA_GATE * auraNominal * light, color),
      (color) => over(fog, FOG_PEAK * fogOpacity, color),
      (color) => screen(accent, RADAR_PEAK * radarNominal * light, color),
      (color) => over(vignette.rgb, vignette.alpha, color),
    ];
    const seen: Rgb[] = [];
    for (let mask = 0; mask < 1 << veils.length; mask++) {
      let color = area;
      for (let i = 0; i < veils.length; i++) if (mask & (1 << i)) color = veils[i](color);
      seen.push(color);
    }
    return extreme(seen);
  };

  // After dark the accent-colored light (aura, radar sweep, focus fill) is
  // added to the map. A pale accent adds a lot, so it is turned down until
  // white map labels still clear their contrast over the brightest spot.
  const mapAreas = [land, parkLand, waterInner, waterOuter];
  const labelsClear = (light: number): boolean =>
    mapAreas.every((area) => luminance(veiled(area, light)) <= NIGHT_MAP_CEILING);
  let light = 1;
  if (!day && !labelsClear(1)) {
    let low = 0;
    let high = 1;
    for (let i = 0; i < 9; i++) {
      const mid = (low + high) / 2;
      if (labelsClear(mid)) low = mid;
      else high = mid;
    }
    light = low;
  }
  const auraOpacity = auraNominal * light;
  const radarOpacity = radarNominal * light;
  const focusAlpha = round3(focusNominal * light);

  // Tints
  const washInk = day ? WASH_INK_DAY : WASH_INK_NIGHT;
  const hover: Paint = { rgb: washInk, alpha: round3(0.06 * tintPinch) };
  const press: Paint = { rgb: washInk, alpha: round3(0.11 * tintPinch) };
  const washAlpha = (0.12 + 0.03 * night) * tintPinch;
  const panelGlow: Paint = { rgb: accent, alpha: round3(0.1 * halo * tintPinch) };

  // Every opaque color text can end up on.
  const veiledLand = [veiled(land, light), veiled(parkLand, light)];
  const veiledWater = [veiled(waterInner, light), veiled(waterOuter, light)];
  const clutter = day ? BLACK : WHITE;
  const panels: Rgb[] = [surface];
  for (const behind of [...veiledLand, ...veiledWater]) {
    panels.push(over(surface, glassAlpha, over(clutter, GLASS_CLUTTER, behind)));
  }
  const bases: Rgb[] = [bg, raised, sunk];
  for (const panel of panels) bases.push(panel, over(panelGlow.rgb, panelGlow.alpha, panel));

  // Hover and press tints can sit on any of them, and a chip can sit on a
  // pressed control, so the deepest plain stack is press with hover on top.
  const tinted = (tint: Paint, backdrops: readonly Rgb[]): Rgb[] => {
    const all = backdrops.slice();
    for (const backdrop of backdrops) all.push(over(tint.rgb, tint.alpha, backdrop));
    return all;
  };
  const withPress = (backdrops: readonly Rgb[]): Rgb[] => tinted(hover, tinted(press, backdrops));

  const restWorst = worst(day, bases);
  const plainWorst = worst(day, withPress(bases));

  // A colored wash (a status chip, a selected option) sits on a surface or on
  // a hovered row. It is thinned, if need be, so that it never makes its
  // backdrop harder to read on than a pressed control already is. Every ink
  // is solved against pressed controls, so every ink also reads on every wash.
  const washBackdrops = tinted(hover, bases);
  const washFits = (color: Rgb, alpha: number): boolean =>
    washBackdrops.every((backdrop) => {
      const y = luminance(over(color, alpha, backdrop));
      return day ? y >= plainWorst : y <= plainWorst;
    });
  const wash = (color: Rgb, nominal: number): Paint => {
    let alpha = nominal;
    if (!washFits(color, alpha)) {
      let low = 0;
      for (let i = 0; i < 10; i++) {
        const mid = (low + alpha) / 2;
        if (washFits(color, mid)) low = mid;
        else alpha = mid;
      }
      alpha = low;
    }
    return { rgb: color, alpha: Math.floor(alpha * 1000) / 1000 };
  };
  const accentWash = wash(accent, (0.13 + 0.03 * night) * tintPinch);
  const stockWash = {
    in: wash(stock.in, washAlpha),
    low: wash(stock.low, washAlpha),
    out: wash(stock.out, washAlpha),
    none: wash(stock.none, washAlpha * 0.8),
  };
  const amberWash = wash(amber, washAlpha);

  // Ink
  const ink = solve(labAt(day ? INK_DAY : INK_NIGHT, t), day, [[plainWorst, 7.5]]);
  const inkDim = solve(labAt(day ? DIM_DAY : DIM_NIGHT, t), day, [
    [restWorst, 7.1],
    [plainWorst, 4.6],
  ]);
  const inkFaint = solve(labAt(day ? FAINT_DAY : FAINT_NIGHT, t), day, [[plainWorst, 4.6]]);
  const inkGhost = solve(labAt(day ? GHOST_DAY : GHOST_NIGHT, t), day, [[restWorst, 2.2]]);

  /** A colored ink that is legible on plain surfaces, pressed controls and washes. */
  const colored = (color: Rgb): Rgb => solve(rgbToLab(color), day, [[plainWorst, 4.6]]);

  const accentInk = colored(accent);
  const stockInk = {
    in: colored(stock.in),
    low: colored(stock.low),
    out: colored(stock.out),
    none: colored(stock.none),
  };
  const amberInk = colored(amber);
  const sign = solve(mixLab(rgbToLab(ink), accentLab, 0.2 * halo), day, [[plainWorst, 4.6]]);
  // Accent button: one polarity all day, dark ink on a lit fill. The fill is
  // the accent itself wherever that is bright enough to carry dark text.
  const onAccent = quantize(labToRgb(ON_ACCENT_BASE));
  const fillFloor = (ratio: number) => ratio * (luminance(onAccent) + 0.05) - 0.05;
  const fill = shiftLightness(accentLab, "lighter", (y) => y >= fillFloor(4.75));
  const fillLab = rgbToLab(fill);
  const fillLow = shiftLightness(
    [fillLab[0] - 0.05, fillLab[1], fillLab[2]],
    "lighter",
    (y) => y >= fillFloor(4.6)
  );
  const fillHigh = quantize(labToRgb([Math.min(0.985, fillLab[0] + 0.07), fillLab[1], fillLab[2]]));

  // Lines, depth
  const line = paint(LINE, t);
  const lineStrong = paint(LINE_STRONG, t);
  const shadow = paint(SHADOW, t);
  const reach = scalarAt(SHADOW_REACH, t);
  const shadowRgb = shadow.rgb;
  const shade = (scale: number) => toRgba(shadowRgb, Math.min(0.92, shadow.alpha * scale));

  const sunLength = Math.hypot(sun.x, sun.y);
  const dayLight = 1 - night;
  const castX = -sun.x * (4 + 7 * sunLength) * dayLight;
  const castY = -sun.y * (4 + 7 * sunLength) * dayLight + 4 * night;
  const castBlur = 5 + 5 * night + 5 * sunLength * dayLight;

  const glow = (strength: number): string => toRgba(accent, strength * halo);
  const signGlow =
    halo < 0.01
      ? "none"
      : "0 0 5px " + glow(0.9) + ", 0 0 16px " + glow(0.7) + ", 0 0 38px " + glow(0.45);

  const vars: Record<string, string> = {
    "--t": String(round3(t)),
    "--bg": toHex(bg),
    "--surface": toHex(surface),
    "--glass": toRgba(surface, glassAlpha),
    "--raised": toHex(raised),
    "--sunk": toHex(sunk),
    "--scrim": css(paint(SCRIM, t)),
    "--hover": css(hover),
    "--press": css(press),
    "--line": css(line),
    "--line-strong": css(lineStrong),
    "--edge": toRgba(WHITE, scalarAt(EDGE, t)),
    "--rim": toRgba(BLACK, scalarAt(RIM, t)),

    "--ink": toHex(ink),
    "--ink-dim": toHex(inkDim),
    "--ink-faint": toHex(inkFaint),
    "--ink-ghost": toHex(inkGhost),
    "--sign": toHex(sign),
    "--sign-glow": signGlow,

    "--accent": toHex(accent),
    "--accent-ink": toHex(accentInk),
    "--accent-fill": toHex(fill),
    "--accent-fill-hi": toHex(fillHigh),
    "--accent-fill-lo": toHex(fillLow),
    "--on-accent": toHex(onAccent),
    "--accent-wash": css(accentWash),
    "--accent-line": toRgba(accent, 0.62),
    "--accent-ring": toRgba(accent, 0.2),
    "--accent-glow": glow(0.55),
    "--accent-glow-soft": glow(0.3),
    "--panel-glow": css(panelGlow),
    "--selection": toRgba(accent, 0.34),

    "--stock-in": toHex(stock.in),
    "--stock-low": toHex(stock.low),
    "--stock-out": toHex(stock.out),
    "--stock-none": toHex(stock.none),
    "--stock-in-ink": toHex(stockInk.in),
    "--stock-low-ink": toHex(stockInk.low),
    "--stock-out-ink": toHex(stockInk.out),
    "--stock-none-ink": toHex(stockInk.none),
    "--stock-in-wash": css(stockWash.in),
    "--stock-low-wash": css(stockWash.low),
    "--stock-out-wash": css(stockWash.out),
    "--stock-none-wash": css(stockWash.none),

    "--amber": toHex(amber),
    "--amber-ink": toHex(amberInk),
    "--amber-wash": css(amberWash),
    "--amber-line": toRgba(amber, 0.6),
    "--gate": toHex(gate),
    "--pink": toHex(quantize(labToRgb(pick(PINK)))),
    "--cyan": toHex(quantize(labToRgb(pick(CYAN)))),
    "--user": toHex(quantize(labToRgb(pick(USER)))),

    "--shadow-sm": "0 1px 2px " + shade(0.5) + ", 0 1px 1px " + shade(0.3),
    "--shadow-md":
      "0 2px 6px " + shade(0.4) + ", 0 " + px(10 * reach) + " " + px(28 * reach) + " -8px " + shade(1),
    "--shadow-lg":
      "0 4px 10px " + shade(0.35) + ", 0 " + px(28 * reach) + " " + px(70 * reach) + " -22px " + shade(1.5),
    "--marker-shadow": px(castX) + " " + px(castY) + " " + px(castBlur) + " " + shade(1.15),

    "--orb-y": round3(scalarAt(ORB_Y, t)) + "%",
    "--orb": toHex(solid(ORB)),
    "--night": String(round3(night)),
    "--halo": String(round3(halo)),
    "--halo-pct": round3(halo * 100) + "%",
    "--night-pct": round3(night * 100) + "%",

    "--sun-x": round3(50 + 46 * sun.x) + "%",
    "--sun-y": round3(50 + 46 * sun.y) + "%",
    "--sun-glow": css(sunGlow),
    "--sun-haze": toRgba(sunGlow.rgb, sunGlow.alpha * 0.45),
    "--aura-opacity": String(round3(auraOpacity)),
    "--fog-color": toHex(fog),
    "--fog-opacity": String(round3(fogOpacity)),
    "--vignette": css(vignette),
    "--radar-opacity": String(round3(radarOpacity)),
    "--sky-top": toHex(solid(SKY_TOP)),
    "--sky-bottom": toHex(solid(SKY_BOTTOM)),
  };

  TIERS.forEach((tier, index) => {
    const color = quantize(labToRgb(pick(tier)));
    vars["--tier-" + (index + 1)] = toHex(color);
    vars["--tier-" + (index + 1) + "-ink"] = toHex(colored(color));
  });

  // Map
  const street = (cls: MapStreetClass): MapStreet => {
    const tracks = STREETS[cls];
    return {
      rgb: toTriplet(labToRgb(labAt(tracks.core, t))),
      alpha: round3(alphaAt(tracks.core, t)),
      casingRgb: toTriplet(labToRgb(labAt(tracks.casing, t))),
      casingAlpha: round3(alphaAt(tracks.casing, t)),
      casingExtra: Math.round(scalarAt(tracks.extra, t) * 100) / 100,
    };
  };
  const coast = paint(COAST, t);
  const contour = paint(CONTOUR, t);
  const seam = paint(SEAM, t);
  const landWorst = worst(day, veiledLand);
  const waterWorst = worst(day, veiledWater);
  const onLand = (tint: Lab, ratio: number): Rgb => solve(tint, day, [[landWorst, ratio]]);
  const hoodTint = labAt(HOOD_LABEL_TINT, t);
  const leadTint = labAt(LEAD_TINT, t);
  const lead = onLand(leadTint, 3.6);

  const map: MapPalette = {
    waterInner: toHex(waterInner),
    waterOuter: toHex(waterOuter),
    graticule: css(paint(GRATICULE, t)),
    coastWide: css(coast),
    coastTight: toRgba(coast.rgb, coast.alpha * 1.7),
    land: toHex(land),
    parkLand: toHex(parkLand),
    parks: css(paint(PARKS, t)),
    contourRgb: toTriplet(contour.rgb),
    contourAlpha: contour.alpha,
    shoreline: css(paint(SHORELINE, t)),
    seamRgb: toTriplet(seam.rgb),
    seamAlpha: seam.alpha,
    streets: {
      local: street("local"),
      collector: street("collector"),
      major: street("major"),
      highway: street("highway"),
      freeway: street("freeway"),
    },
    accent: toHex(accent),
    focusFill: toRgba(accent, focusAlpha),
    focusLabel: toHex(onLand(accentLab, 4.6)),
    hoodLabel: toHex(onLand(hoodTint, 5)),
    parkLabel: toHex(onLand(labAt(PARK_LABEL_TINT, t), 4.6)),
    streetLabel: toHex(onLand(hoodTint, 7.1)),
    streetLabelMinor: toHex(onLand(hoodTint, 5)),
    waterLabel: toHex(solve(labAt(WATER_LABEL_TINT, t), day, [[waterWorst, 4.6]])),
    landHalo: toRgba(land, 0.92),
    parkHalo: toRgba(parkLand, 0.92),
    waterHalo: toRgba(waterInner, 0.92),
    leadRgb: toTriplet(lead),
    leadFill: toRgba(land, scalarAt(LEAD_FILL_ALPHA, t)),
    leadLabel: toHex(onLand(leadTint, 4.6)),
    leadHover: toHex(onLand(hoodTint, 7.1)),
  };

  vars["--lead-line"] = toRgba(lead, 0.9);
  vars["--lead-dot"] = toRgba(lead, 0.9);
  vars["--lead-fill"] = map.leadFill;
  vars["--lead-strong"] = map.leadHover;
  vars["--map-water"] = map.waterOuter;

  return { t, polarity: day ? "day" : "night", vars, map, themeColor: toHex(bg) };
}
