/**
 * WCAG 2.x contrast, written out independently of the theme engine so the
 * tests do not check the engine against its own arithmetic.
 */

export type Rgb = [number, number, number];

export interface Paint {
  rgb: Rgb;
  alpha: number;
}

/** Parses the color formats the theme emits: `#rrggbb` and `rgba(r, g, b, a)`. */
export function parseColor(value: string): Paint {
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], alpha: 1 };
  }
  const rgba = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(value.trim());
  if (rgba) {
    return {
      rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])],
      alpha: rgba[4] === undefined ? 1 : Number(rgba[4]),
    };
  }
  throw new Error(`Unrecognised color: ${value}`);
}

export function opaque(value: string): Rgb {
  const paint = parseColor(value);
  if (paint.alpha !== 1) throw new Error(`Expected an opaque color, got ${value}`);
  return paint.rgb;
}

/** Source-over compositing in sRGB, the way browsers blend. */
export function over(top: Paint, bottom: Rgb): Rgb {
  return [
    top.rgb[0] * top.alpha + bottom[0] * (1 - top.alpha),
    top.rgb[1] * top.alpha + bottom[1] * (1 - top.alpha),
    top.rgb[2] * top.alpha + bottom[2] * (1 - top.alpha),
  ];
}

/** `mix-blend-mode: screen` of a color at an opacity. */
export function screen(top: Paint, bottom: Rgb): Rgb {
  const blend = (t: number, b: number) => 255 - ((255 - b) * (255 - t * top.alpha)) / 255;
  return [blend(top.rgb[0], bottom[0]), blend(top.rgb[1], bottom[1]), blend(top.rgb[2], bottom[2])];
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(rgb: Rgb): number {
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

export function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export const AA = 4.5;
export const AAA = 7;
/** WCAG 1.4.11: graphics and interface components. */
export const GRAPHIC = 3;
