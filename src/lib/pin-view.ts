import type { Candidate } from "./candidates";
import { hasFlavor, type FlavorTheme } from "./flavors";
import { neighborhoodAt } from "./neighborhoods";
import { priceTier, type PriceTier } from "./pricing";
import { stockKey, type StockKey } from "./status";
import type { LatLng, Pin } from "./types";
import { haversineDistance, isFresh, verifiedAt } from "./utils";

/** A verified sighting plus everything the UI derives from it. */
export interface PinView {
  pin: Pin;
  hood: string | null;
  tier: PriceTier | null;
  stock: StockKey;
  /** Stock confirmed within the last day. */
  fresh: boolean;
  verifiedAt: string;
  /** Carries the active flavor (always false when no flavor is selected). */
  matchesFlavor: boolean;
  distanceMi: number | null;
}

export function toPinView(
  pin: Pin,
  context: { now: number; flavor: FlavorTheme | null; userLocation: LatLng | null }
): PinView {
  const { now, flavor, userLocation } = context;
  const stock = stockKey(pin);
  // Flavors and price on record predate a "doesn't carry" report, so they no longer count.
  const sellsZyn = stock !== "not_carried";
  return {
    pin,
    hood: neighborhoodAt(pin.lat, pin.lng),
    tier: sellsZyn ? priceTier(pin.price) : null,
    stock,
    fresh: isFresh(pin, now),
    verifiedAt: verifiedAt(pin),
    matchesFlavor: flavor && sellsZyn ? hasFlavor(pin.flavors, flavor) : false,
    distanceMi: userLocation
      ? haversineDistance(userLocation.lat, userLocation.lng, pin.lat, pin.lng)
      : null,
  };
}

/** An unverified lead plus derived location context. Never carries stock, flavor or price fields. */
export interface LeadView {
  lead: Candidate;
  hood: string | null;
  distanceMi: number | null;
}

export function toLeadView(lead: Candidate, userLocation: LatLng | null): LeadView {
  return {
    lead,
    hood: neighborhoodAt(lead.lat, lead.lng),
    distanceMi: userLocation
      ? haversineDistance(userLocation.lat, userLocation.lng, lead.lat, lead.lng)
      : null,
  };
}

export type SortMode = "freshest" | "cheapest" | "nearest";

export function sortPinViews(views: PinView[], sort: SortMode): PinView[] {
  const sorted = [...views];
  switch (sort) {
    case "freshest":
      return sorted.sort((a, b) => Date.parse(b.verifiedAt) - Date.parse(a.verifiedAt));
    case "cheapest":
      return sorted.sort(
        (a, b) =>
          (a.tier?.low ?? Infinity) - (b.tier?.low ?? Infinity) ||
          Date.parse(b.verifiedAt) - Date.parse(a.verifiedAt)
      );
    case "nearest":
      return sorted.sort((a, b) => (a.distanceMi ?? Infinity) - (b.distanceMi ?? Infinity));
    default: {
      const unreachable: never = sort;
      return unreachable;
    }
  }
}
