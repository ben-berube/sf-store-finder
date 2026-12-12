import { isNotCarried } from "./status";
import { PRICE_RANGES, type Pin, type PriceRange } from "./types";

export interface PriceTier {
  range: PriceRange;
  /** Compact label for map pins. */
  short: string;
  low: number;
  /** `null` for the open-ended top tier. */
  high: number | null;
  /** Value used for averages: the middle of the range, or the floor of "$14+". */
  mid: number;
  /** Graphic color, for fills and rings (a custom property set by the solar theme). */
  color: string;
  /** Text color with guaranteed contrast on any surface. */
  ink: string;
}

export const PRICE_TIERS: PriceTier[] = PRICE_RANGES.map((range, index) => {
  const [low, high] = range.match(/[\d.]+/g)!.map(Number);
  return {
    range,
    short: high === undefined ? `$${low}+` : `$${low}`,
    low,
    high: high ?? null,
    mid: high === undefined ? low : (low + high) / 2,
    color: `var(--tier-${index + 1})`,
    ink: `var(--tier-${index + 1}-ink)`,
  };
});

const TIER_BY_RANGE = new Map<string, PriceTier>(PRICE_TIERS.map((t) => [t.range, t]));

/** Resolves the stored price text to a tier. Free-text legacy prices match on their first number. */
export function priceTier(price: string | null | undefined): PriceTier | null {
  if (!price) return null;
  const exact = TIER_BY_RANGE.get(price);
  if (exact) return exact;
  const first = price.match(/[\d.]+/);
  if (!first) return null;
  const value = parseFloat(first[0]);
  if (!Number.isFinite(value)) return null;
  for (let i = PRICE_TIERS.length - 1; i >= 0; i--) {
    if (value >= PRICE_TIERS[i].low) return PRICE_TIERS[i];
  }
  return PRICE_TIERS[0];
}

/** Sort key for a price: the low end of its range. */
export function priceFloor(price: string | null | undefined): number | null {
  return priceTier(price)?.low ?? null;
}

export function formatDollars(value: number): string {
  return `$${value.toFixed(2)}`;
}

export interface NeighborhoodPulse {
  name: string;
  count: number;
  /** Sightings with a reported price. */
  priced: number;
  avg: number | null;
  inStock: number;
}

export interface PricePulse {
  /** Sightings that reported a price. */
  priced: number;
  avg: number | null;
  cheapest: Pin | null;
  neighborhoods: NeighborhoodPulse[];
  cheapestNeighborhood: NeighborhoodPulse | null;
}

/**
 * Citywide and per-neighborhood price summary. Averages use the midpoint of
 * each reported range, so they are estimates and are labelled as such in the UI.
 */
export function computePricePulse(
  pins: Pin[],
  neighborhoodOf: (pin: Pin) => string | null
): PricePulse {
  let sum = 0;
  let priced = 0;
  let cheapest: Pin | null = null;
  let cheapestFloor = Infinity;
  const hoods = new Map<string, { count: number; priced: number; sum: number; inStock: number }>();

  for (const pin of pins) {
    if (isNotCarried(pin)) continue;
    const tier = priceTier(pin.price);
    const hood = neighborhoodOf(pin);
    let entry = hood ? hoods.get(hood) : undefined;
    if (hood && !entry) {
      entry = { count: 0, priced: 0, sum: 0, inStock: 0 };
      hoods.set(hood, entry);
    }
    if (entry) {
      entry.count += 1;
      if (pin.availability === "in_stock") entry.inStock += 1;
    }
    if (!tier) continue;
    sum += tier.mid;
    priced += 1;
    if (entry) {
      entry.priced += 1;
      entry.sum += tier.mid;
    }
    const outOfStock = pin.availability === "out_of_stock";
    if (!outOfStock && tier.low < cheapestFloor) {
      cheapestFloor = tier.low;
      cheapest = pin;
    }
  }

  const neighborhoods: NeighborhoodPulse[] = [...hoods.entries()]
    .map(([name, h]) => ({
      name,
      count: h.count,
      priced: h.priced,
      avg: h.priced > 0 ? h.sum / h.priced : null,
      inStock: h.inStock,
    }))
    .sort((a, b) => (a.avg ?? Infinity) - (b.avg ?? Infinity) || b.count - a.count);

  return {
    priced,
    avg: priced > 0 ? sum / priced : null,
    cheapest,
    neighborhoods,
    cheapestNeighborhood: neighborhoods.find((h) => h.avg !== null) ?? null,
  };
}
