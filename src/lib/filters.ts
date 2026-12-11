import type { Candidate, CandidateCategory } from "./candidates";
import { hasFlavor } from "./flavors";
import { contains, type Neighborhood } from "./neighborhoods";
import { priceBandOf } from "./pricing";
import { pinStatus, type LatLng, type Pin } from "./types";
import { haversineDistance, lastVerifiedAt } from "./utils";

export type QuickFilter = "best_price" | "freshest";

export interface Filters {
  /** Flavor name, e.g. "Cool Mint". */
  flavor: string | null;
  /** Index into PRICE_BANDS. */
  band: number | null;
  hood: Neighborhood | null;
  inStockOnly: boolean;
  quick: QuickFilter | null;
}

export const NO_FILTERS: Filters = {
  flavor: null,
  band: null,
  hood: null,
  inStockOnly: false,
  quick: null,
};

function onShelf(pin: Pin): boolean {
  const status = pinStatus(pin);
  return status === "in_stock" || status === "limited";
}

/** Neighborhood and flavor only: the scope the price index summarises. */
export function scopePins(pins: Pin[], filters: Pick<Filters, "flavor" | "hood">): Pin[] {
  const { flavor, hood } = filters;
  if (!flavor && !hood) return pins;
  return pins.filter(
    (pin) =>
      (!hood || contains(hood, pin.lat, pin.lng)) && (!flavor || hasFlavor(pin.flavors, flavor))
  );
}

export function distanceFrom(origin: LatLng | null, point: LatLng): number | null {
  return origin ? haversineDistance(origin.lat, origin.lng, point.lat, point.lng) : null;
}

/** How far "nearby" reaches for the best-price filter, in miles. */
const NEARBY_MILES = 1.25;

/**
 * Applies every filter. `origin` only matters for "best price nearby": with
 * no neighborhood chosen it keeps to stores within walking distance, unless
 * there are none, in which case the whole city is fair game.
 */
export function filterPins(pins: Pin[], filters: Filters, origin: LatLng | null = null): Pin[] {
  const { band, inStockOnly, quick, hood } = filters;
  const matched = scopePins(pins, filters).filter((pin) => {
    if (band !== null && priceBandOf(pin.price)?.index !== band) return false;
    if (inStockOnly && !onShelf(pin)) return false;
    if (quick === "best_price" && (!onShelf(pin) || !priceBandOf(pin.price))) return false;
    if (quick === "freshest" && pinStatus(pin) !== "in_stock") return false;
    return true;
  });

  if (quick !== "best_price" || hood || !origin) return matched;
  const nearby = matched.filter((pin) => (distanceFrom(origin, pin) ?? 0) <= NEARBY_MILES);
  return nearby.length ? nearby : matched;
}

const verifiedTime = (pin: Pin) => new Date(lastVerifiedAt(pin)).getTime();

/**
 * Orders sightings for the list. `origin` is the user's location when shared,
 * otherwise the map centre, and only breaks ties unless sorting by distance.
 */
export function sortPins(pins: Pin[], quick: QuickFilter | null, origin: LatLng | null): Pin[] {
  const distance = (pin: Pin) => distanceFrom(origin, pin) ?? 0;
  const sorted = [...pins];

  switch (quick) {
    case "best_price":
      return sorted.sort(
        (a, b) =>
          (priceBandOf(a.price)?.index ?? 99) - (priceBandOf(b.price)?.index ?? 99) ||
          distance(a) - distance(b)
      );
    case "freshest":
      return sorted.sort((a, b) => verifiedTime(b) - verifiedTime(a));
    case null:
      break;
    default: {
      const unhandled: never = quick;
      return unhandled;
    }
  }

  // Default: stores that carry it first, then nearest, then most recent.
  const rank = (pin: Pin) => {
    const status = pinStatus(pin);
    return status === "not_carried" ? 2 : status === "out_of_stock" ? 1 : 0;
  };
  return sorted.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (origin ? distance(a) - distance(b) : 0) ||
      verifiedTime(b) - verifiedTime(a)
  );
}

/** Sightings per flavor among stores that currently carry the product. */
export function flavorCounts(pins: Pin[], names: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const name of names) counts[name] = 0;
  for (const pin of pins) {
    if (pinStatus(pin) === "not_carried") continue;
    for (const name of names) if (hasFlavor(pin.flavors, name)) counts[name]++;
  }
  return counts;
}

export function filterLeads(
  leads: Candidate[],
  hood: Neighborhood | null,
  category: CandidateCategory | null
): Candidate[] {
  if (!hood && !category) return leads;
  return leads.filter(
    (lead) =>
      (!category || lead.category === category) && (!hood || contains(hood, lead.lat, lead.lng))
  );
}

export function sortLeads(leads: Candidate[], origin: LatLng | null): Candidate[] {
  if (!origin) return leads;
  return [...leads].sort(
    (a, b) =>
      haversineDistance(origin.lat, origin.lng, a.lat, a.lng) -
      haversineDistance(origin.lat, origin.lng, b.lat, b.lng)
  );
}

/** Case-insensitive match on every word of the query. */
export function matchesQuery(query: string, ...fields: Array<string | null | undefined>): boolean {
  const haystack = fields.filter(Boolean).join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}
