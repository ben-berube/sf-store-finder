/**
 * Color math for the solar theme: sRGB, OKLab/OKLCH, WCAG luminance and
 * contrast, and the two blend operations the browser performs on our tokens
 * (source-over compositing and `color-mix(in srgb)`).
 *
 * Dependency-free on purpose: this file is bundled into the pre-paint boot
 * script as well as the app.
 */

/** Gamma-encoded sRGB, each channel 0..1. */
export type Rgb = readonly [number, number, number];
/** OKLab: lightness 0..1, then the a and b opponent axes. */
export type Lab = readonly [number, number, number];

export const BLACK: Rgb = [0, 0, 0];
export const WHITE: Rgb = [1, 1, 1];

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function parseHex(hex: string): Rgb {
  const text = hex.charAt(0) === "#" ? hex.slice(1) : hex;
  const full =
    text.length === 3
      ? text.charAt(0) + text.charAt(0) + text.charAt(1) + text.charAt(1) + text.charAt(2) + text.charAt(2)
      : text;
  const value = parseInt(full, 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function channel(value: number): number {
  return Math.round(clamp01(value) * 255);
}

/** Snaps a color to the 8-bit values a browser will actually paint. */
export function quantize(rgb: Rgb): Rgb {
  return [channel(rgb[0]) / 255, channel(rgb[1]) / 255, channel(rgb[2]) / 255];
}

export function toHex(rgb: Rgb): string {
  const value = (channel(rgb[0]) << 16) | (channel(rgb[1]) << 8) | channel(rgb[2]);
  return "#" + (value + 0x1000000).toString(16).slice(1);
}

/** `rgba()` with an 8-bit color and a three-decimal alpha. */
export function toRgba(rgb: Rgb, alpha: number): string {
  const a = Math.round(clamp01(alpha) * 1000) / 1000;
  return "rgba(" + channel(rgb[0]) + ", " + channel(rgb[1]) + ", " + channel(rgb[2]) + ", " + a + ")";
}

/** "r, g, b" for building `rgba()` strings with a varying alpha (canvas). */
export function toTriplet(rgb: Rgb): string {
  return channel(rgb[0]) + ", " + channel(rgb[1]) + ", " + channel(rgb[2]);
}

function toLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

function toGamma(value: number): number {
  return value <= 0.0031308 ? value * 12.92 : 1.055 * Math.pow(value, 1 / 2.4) - 0.055;
}

/** WCAG 2.x relative luminance. */
export function luminance(rgb: Rgb): number {
  return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
}

export function contrastOfLuminance(a: number, b: number): number {
  return a > b ? (a + 0.05) / (b + 0.05) : (b + 0.05) / (a + 0.05);
}

/** WCAG 2.x contrast ratio, 1..21. */
export function contrast(a: Rgb, b: Rgb): number {
  return contrastOfLuminance(luminance(a), luminance(b));
}

export function rgbToLab(rgb: Rgb): Lab {
  const r = toLinear(rgb[0]);
  const g = toLinear(rgb[1]);
  const b = toLinear(rgb[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLab to sRGB without clamping; out-of-gamut colors land outside 0..1. */
function labToRgbRaw(lab: Lab): [number, number, number] {
  const l = Math.pow(lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2], 3);
  const m = Math.pow(lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2], 3);
  const s = Math.pow(lab[0] - 0.0894841775 * lab[1] - 1.291485548 * lab[2], 3);
  return [
    toGamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toGamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toGamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

function inGamut(rgb: readonly number[]): boolean {
  const slack = 0.0005;
  return (
    rgb[0] >= -slack && rgb[0] <= 1 + slack &&
    rgb[1] >= -slack && rgb[1] <= 1 + slack &&
    rgb[2] >= -slack && rgb[2] <= 1 + slack
  );
}

/** OKLab to displayable sRGB. Out-of-gamut colors keep lightness and hue and give up chroma. */
export function labToRgb(lab: Lab): Rgb {
  const raw = labToRgbRaw(lab);
  if (inGamut(raw)) return [clamp01(raw[0]), clamp01(raw[1]), clamp01(raw[2])];
  let low = 0;
  let high = 1;
  let best: [number, number, number] = labToRgbRaw([lab[0], 0, 0]);
  for (let i = 0; i < 10; i++) {
    const mid = (low + high) / 2;
    const candidate = labToRgbRaw([lab[0], lab[1] * mid, lab[2] * mid]);
    if (inGamut(candidate)) {
      best = candidate;
      low = mid;
    } else {
      high = mid;
    }
  }
  return [clamp01(best[0]), clamp01(best[1]), clamp01(best[2])];
}

export function mixLab(a: Lab, b: Lab, weight: number): Lab {
  return [
    a[0] + (b[0] - a[0]) * weight,
    a[1] + (b[1] - a[1]) * weight,
    a[2] + (b[2] - a[2]) * weight,
  ];
}

/** Same lightness-independent color (hue and chroma) at a new OKLab lightness. */
export function withLightness(lab: Lab, lightness: number): Lab {
  return [lightness, lab[1], lab[2]];
}

/**
 * Source-over compositing of a translucent color on an opaque one, in gamma
 * space, which is how browsers blend backgrounds.
 */
export function over(top: Rgb, alpha: number, bottom: Rgb): Rgb {
  return [
    top[0] * alpha + bottom[0] * (1 - alpha),
    top[1] * alpha + bottom[1] * (1 - alpha),
    top[2] * alpha + bottom[2] * (1 - alpha),
  ];
}

/** `color-mix(in srgb, a weight, b)`. */
export function mixSrgb(a: Rgb, b: Rgb, weightOfA: number): Rgb {
  return over(a, weightOfA, b);
}

/**
 * Moves `color` along the OKLab lightness axis, keeping its hue, until its
 * luminance satisfies `accept`. Returns the closest passing color to the
 * original; if nothing passes, the extreme (black or white) in that direction.
 */
export function shiftLightness(
  color: Lab,
  direction: "darker" | "lighter",
  accept: (luminanceOfCandidate: number) => boolean
): Rgb {
  const start = quantize(labToRgb(color));
  if (accept(luminance(start))) return start;
  const limit = direction === "darker" ? 0 : 1;
  let near = color[0];
  let far = limit;
  let best: Rgb = direction === "darker" ? BLACK : WHITE;
  if (!accept(luminance(best))) return best;
  for (let i = 0; i < 14; i++) {
    const mid = (near + far) / 2;
    const candidate = quantize(labToRgb(withLightness(color, mid)));
    if (accept(luminance(candidate))) {
      best = candidate;
      far = mid;
    } else {
      near = mid;
    }
  }
  return best;
}
