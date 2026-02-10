export interface FlavorTheme {
  id: string;
  name: string;
  color: string;
  light: string;
  dark: string;
}

export const FLAVORS: FlavorTheme[] = [
  { id: "cool-mint", name: "Cool Mint", color: "#4AADD2", light: "#E8F4F8", dark: "#2C8AAF" },
  { id: "peppermint", name: "Peppermint", color: "#1E5FA6", light: "#E3EDF7", dark: "#164A82" },
  { id: "spearmint", name: "Spearmint", color: "#2D8B4E", light: "#E5F3EB", dark: "#1F6B3A" },
  { id: "wintergreen", name: "Wintergreen", color: "#1A6B5C", light: "#E2F0ED", dark: "#145649" },
  { id: "menthol", name: "Menthol", color: "#58B4C9", light: "#E6F4F8", dark: "#3A8FA3" },
  { id: "original", name: "Original", color: "#2E3A4F", light: "#E8EAF0", dark: "#1C2535" },
  { id: "citrus", name: "Citrus", color: "#E8832A", light: "#FDF0E3", dark: "#C46B1E" },
  { id: "coffee", name: "Coffee", color: "#6B3A2A", light: "#F0E8E4", dark: "#5A3023" },
  { id: "cinnamon", name: "Cinnamon", color: "#C23B22", light: "#F8E8E5", dark: "#A12F1B" },
  { id: "classic", name: "Classic", color: "#5C6B7A", light: "#ECEEF1", dark: "#3F4D5C" },
  { id: "smooth", name: "Smooth", color: "#8C8C8C", light: "#F0F0F0", dark: "#6B6B6B" },
];

/** Neutral theme used when no flavor filter is active */
export const NEUTRAL_THEME: FlavorTheme = {
  id: "all",
  name: "All",
  color: "#6366F1",
  light: "#EEF2FF",
  dark: "#4338CA",
};

export const DEFAULT_FLAVOR = NEUTRAL_THEME;

export function applyFlavorTheme(flavor: FlavorTheme) {
  const root = document.documentElement;
  root.style.setProperty("--accent", flavor.color);
  root.style.setProperty("--accent-light", flavor.light);
  root.style.setProperty("--accent-dark", flavor.dark);
}
