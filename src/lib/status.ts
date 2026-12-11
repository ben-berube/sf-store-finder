import type { Availability, CheckIn, CheckInReport, Pin } from "./types";

/** Everything a verified sighting can say about stock. */
export type StockKey = Availability | "not_carried" | "unknown";

export function stockKey(pin: Pick<Pin, "availability" | "carries">): StockKey {
  if (isNotCarried(pin)) return "not_carried";
  return pin.availability ?? "unknown";
}

export function checkinStockKey(checkin: CheckIn): StockKey {
  if (isNotCarried(checkin)) return "not_carried";
  return checkin.availability;
}

/** "Doesn't carry" is stored as out of stock plus `carries: false`. */
export function isNotCarried(record: { availability: Availability | null; carries?: boolean | null }): boolean {
  return record.carries === false && record.availability !== "in_stock" && record.availability !== "limited";
}

export interface StockMeta {
  label: string;
  short: string;
  /** CSS color (a custom property reference). */
  color: string;
}

export const STOCK_META: Record<StockKey, StockMeta> = {
  in_stock: { label: "In stock", short: "In", color: "var(--stock-in)" },
  limited: { label: "Running low", short: "Low", color: "var(--stock-low)" },
  out_of_stock: { label: "Out of stock", short: "Out", color: "var(--stock-out)" },
  not_carried: { label: "Doesn't carry", short: "N/A", color: "var(--stock-none)" },
  unknown: { label: "Stock not reported", short: "?", color: "var(--stock-none)" },
};

/**
 * Maps a report to the columns it writes. The UI offers "Out" (sold here, none
 * on the shelf) and "Doesn't carry" as separate choices, so both are explicit
 * statements about `carries`.
 */
export function reportToFields(report: CheckInReport): {
  availability: Availability;
  carries: boolean;
} {
  switch (report) {
    case "in_stock":
    case "limited":
      return { availability: report, carries: true };
    case "out_of_stock":
      return { availability: "out_of_stock", carries: true };
    case "not_carried":
      return { availability: "out_of_stock", carries: false };
    default: {
      const unreachable: never = report;
      return unreachable;
    }
  }
}
