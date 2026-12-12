/**
 * Writes a theme onto the document. Dependency-free: bundled into the
 * pre-paint boot script.
 */

import type { SolarTheme } from "./theme";

const written = new Map<string, string>();

/** Sets only the custom properties whose value changed since the last call. */
export function applyTheme(theme: SolarTheme, root: HTMLElement): void {
  const style = root.style;
  const vars = theme.vars;
  for (const name in vars) {
    const value = vars[name];
    if (written.get(name) !== value) {
      style.setProperty(name, value);
      written.set(name, value);
    }
  }
  const scheme = theme.polarity === "day" ? "light" : "dark";
  if (written.get("color-scheme") !== scheme) {
    style.setProperty("color-scheme", scheme);
    root.setAttribute("data-polarity", theme.polarity);
    written.set("color-scheme", scheme);
  }
  if (written.get("theme-color") !== theme.themeColor) {
    const meta = root.ownerDocument.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", theme.themeColor);
      written.set("theme-color", theme.themeColor);
    }
  }
}

/** The theme as a `:root` rule, for the server-rendered default. */
export function themeToCss(theme: SolarTheme): string {
  let body = "color-scheme:" + (theme.polarity === "day" ? "light" : "dark") + ";";
  for (const name in theme.vars) body += name + ":" + theme.vars[name] + ";";
  return ":root{" + body + "}";
}
