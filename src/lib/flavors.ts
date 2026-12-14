import { contrast, parseHex } from "./solar/color";
import { NEUTRAL_ACCENT, accentFromHex, type AccentInput } from "./solar/theme";

export interface FlavorTheme {
  id: string;
  name: string;
  color: string;
  light: string;
  dark: string;
  /** Luminous variant of `color`: the accent after dark. */
  glow: string;
}

export const FLAVORS: FlavorTheme[] = [
  { id: "cool-mint", name: "Cool Mint", color: "#4AADD2", light: "#E8F4F8", dark: "#2C8AAF", glow: "#5CCBF5" },
  { id: "peppermint", name: "Peppermint", color: "#1E5FA6", light: "#E3EDF7", dark: "#164A82", glow: "#4F9DFF" },
  { id: "spearmint", name: "Spearmint", color: "#2D8B4E", light: "#E5F3EB", dark: "#1F6B3A", glow: "#3FE283" },
  { id: "wintergreen", name: "Wintergreen", color: "#1A6B5C", light: "#E2F0ED", dark: "#145649", glow: "#2CDDB8" },
  { id: "menthol", name: "Menthol", color: "#58B4C9", light: "#E6F4F8", dark: "#3A8FA3", glow: "#86EBFF" },
  { id: "original", name: "Original", color: "#2E3A4F", light: "#E8EAF0", dark: "#1C2535", glow: "#9FB6E0" },
  { id: "citrus", name: "Citrus", color: "#E8832A", light: "#FDF0E3", dark: "#C46B1E", glow: "#FF9D3F" },
  { id: "coffee", name: "Coffee", color: "#6B3A2A", light: "#F0E8E4", dark: "#5A3023", glow: "#D9925F" },
  { id: "cinnamon", name: "Cinnamon", color: "#C23B22", light: "#F8E8E5", dark: "#A12F1B", glow: "#FF5C3D" },
  { id: "classic", name: "Classic", color: "#5C6B7A", light: "#ECEEF1", dark: "#3F4D5C", glow: "#AEC2D6" },
  { id: "smooth", name: "Smooth", color: "#8C8C8C", light: "#F0F0F0", dark: "#6B6B6B", glow: "#DADAE2" },
];

/** Neutral theme used when no flavor filter is active */
export const NEUTRAL_THEME: FlavorTheme = {
  id: "all",
  name: "All",
  color: "#DD4A1F",
  light: "#FBE9E2",
  dark: "#B23A16",
  glow: "#FFB24A",
};

export const DEFAULT_FLAVOR = NEUTRAL_THEME;

const MARK_LIGHT = "#ffffff";
const MARK_DARK = "#05060a";

/** Lettering color for a flavor's puck: whichever of light or dark reads better on the tin color. */
export function flavorMarkInk(flavor: FlavorTheme): string {
  const face = parseHex(flavor.color);
  return contrast(parseHex(MARK_LIGHT), face) >= contrast(parseHex(MARK_DARK), face) ? MARK_LIGHT : MARK_DARK;
}

const ACCENTS = new Map<string, AccentInput>();

/** The accent the solar theme blends for a flavor: its tin color by day, its glow by night. */
export function flavorAccent(flavor: FlavorTheme | null): AccentInput {
  if (!flavor) return NEUTRAL_ACCENT;
  let accent = ACCENTS.get(flavor.id);
  if (!accent) {
    accent = accentFromHex(flavor.color, flavor.glow);
    ACCENTS.set(flavor.id, accent);
  }
  return accent;
}

const FLAVOR_BY_NAME = new Map(FLAVORS.map((f) => [f.name.toLowerCase(), f]));
const FLAVOR_BY_ID = new Map(FLAVORS.map((f) => [f.id, f]));

export function flavorByName(name: string): FlavorTheme | undefined {
  return FLAVOR_BY_NAME.get(name.trim().toLowerCase());
}

export function flavorById(id: string): FlavorTheme | undefined {
  return FLAVOR_BY_ID.get(id);
}

/** Splits the comma-separated `flavors` column into trimmed names. */
export function parseFlavors(flavors: string | null | undefined): string[] {
  if (!flavors) return [];
  return flavors
    .split(",")
    .map((f) => f.trim())
    .filter(Boolean);
}

/** Substring match, so free-text legacy values like "Cool Mint 6mg" still count. */
export function hasFlavor(flavors: string | null | undefined, flavor: FlavorTheme): boolean {
  return Boolean(flavors?.toLowerCase().includes(flavor.name.toLowerCase()));
}

/** Free-text flavor entries that are not one of the known flavors. */
export function otherFlavors(flavors: string | null | undefined): string[] {
  return parseFlavors(flavors).filter(
    (entry) => !FLAVORS.some((f) => entry.toLowerCase().includes(f.name.toLowerCase()))
  );
}

/** Two-letter mark stamped on a flavor tin. */
export function flavorMark(flavor: FlavorTheme): string {
  const words = flavor.name.split(" ");
  return words.length > 1
    ? (words[0][0] + words[1][0]).toUpperCase()
    : flavor.name.slice(0, 2).toUpperCase();
}
