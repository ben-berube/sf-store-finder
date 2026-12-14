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
  /** Graphic color, for dots and rings (a custom property set by the solar theme). */
  color: string;
  /** Text color with guaranteed contrast on any surface and on `wash`. */
  ink: string;
  /** Translucent fill behind the text. */
  wash: string;
}

function stockMeta(label: string, short: string, token: string): StockMeta {
  return {
    label,
    short,
    color: `var(--stock-${token})`,
    ink: `var(--stock-${token}-ink)`,
    wash: `var(--stock-${token}-wash)`,
  };
}

export const STOCK_META: Record<StockKey, StockMeta> = {
  in_stock: stockMeta("In stock", "In", "in"),
  limited: stockMeta("Running low", "Low", "low"),
  out_of_stock: stockMeta("Out of stock", "Out", "out"),
  not_carried: stockMeta("Doesn't carry", "N/A", "none"),
  unknown: stockMeta("Stock not reported", "?", "none"),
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
