import { PRICE_RANGES, pinStatus, type Pin } from "./types";
import { parsePrice } from "./utils";

export interface PriceBand {
  index: number;
  /** Stored value, e.g. "$6 - $7". */
  label: string;
  /** Compact display, e.g. "$6–7". */
  short: string;
  low: number;
  /** `null` for the open-ended top band. */
  high: number | null;
}

export const PRICE_BANDS: PriceBand[] = PRICE_RANGES.map((label, index) => {
  const numbers = label.match(/\d+/g)?.map(Number) ?? [0];
  const low = numbers[0];
  const high = numbers.length > 1 ? numbers[1] : null;
  return {
    index,
    label,
    short: high === null ? `$${low}+` : `$${low}–${high}`,
    low,
    high,
  };
});

/** Maps any stored price string onto one of the seven bands. */
export function priceBandOf(price: string | null | undefined): PriceBand | null {
  if (!price) return null;
  const exact = PRICE_BANDS.find((b) => b.label === price);
  if (exact) return exact;
  const value = parsePrice(price);
  if (value === null) return null;
  return (
    PRICE_BANDS.find((b) => value >= b.low && (b.high === null || value < b.high)) ??
    (value < PRICE_BANDS[0].low ? PRICE_BANDS[0] : PRICE_BANDS[PRICE_BANDS.length - 1])
  );
}

export function formatPrice(price: string | null | undefined): string | null {
  if (!price) return null;
  return priceBandOf(price)?.short ?? price;
}

export interface PriceIndex {
  /** Sightings per band, in band order. */
  counts: number[];
  priced: number;
  /** Band containing the median priced sighting. */
  median: PriceBand | null;
  lowest: PriceBand | null;
  highest: PriceBand | null;
  inStock: number;
  limited: number;
  out: number;
  notCarried: number;
  /** Sightings where the store carries the product. */
  carrying: number;
  total: number;
}

/**
 * Summary of what the community has reported. Prices are bands rather than
 * exact amounts, so the index reports the median band instead of inventing a
 * dollars-and-cents average.
 */
export function buildPriceIndex(pins: Pin[]): PriceIndex {
  const counts = PRICE_BANDS.map(() => 0);
  let priced = 0;
  let inStock = 0;
  let limited = 0;
  let out = 0;
  let notCarried = 0;

  for (const pin of pins) {
    const status = pinStatus(pin);
    if (status === "not_carried") {
      notCarried++;
      continue;
    }
    if (status === "in_stock") inStock++;
    else if (status === "limited") limited++;
    else if (status === "out_of_stock") out++;

    const band = priceBandOf(pin.price);
    if (band) {
      counts[band.index]++;
      priced++;
    }
  }

  let median: PriceBand | null = null;
  if (priced > 0) {
    const target = (priced + 1) / 2;
    let seen = 0;
    for (const band of PRICE_BANDS) {
      seen += counts[band.index];
      if (seen >= target) {
        median = band;
        break;
      }
    }
  }

  const present = PRICE_BANDS.filter((b) => counts[b.index] > 0);

  return {
    counts,
    priced,
    median,
    lowest: present[0] ?? null,
    highest: present[present.length - 1] ?? null,
    inStock,
    limited,
    out,
    notCarried,
    carrying: pins.length - notCarried,
    total: pins.length,
  };
}
