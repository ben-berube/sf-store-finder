import type { CSSProperties } from "react";
import { flavorAccent, type FlavorTheme } from "./flavors";
import { T_NEON } from "./solar/phase";
import { buildTheme } from "./solar/theme";

/**
 * The theme engine's midnight tokens, scoped to one element. Zyn Wrapped is a
 * night sky at any hour, and its text keeps the contrast the engine solves for.
 */
export function nightStyle(flavor: FlavorTheme | null = null): CSSProperties {
  return {
    ...(buildTheme({ t: T_NEON, accent: flavorAccent(flavor) }).vars as CSSProperties),
    colorScheme: "dark",
  };
}

export const NIGHT_STYLE = nightStyle();
