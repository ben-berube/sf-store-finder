export type Availability = "in_stock" | "limited" | "out_of_stock";

export const AVAILABILITIES: readonly Availability[] = [
  "in_stock",
  "limited",
  "out_of_stock",
];

/**
 * A verified community sighting — one row of the `pins` table.
 *
 * The first block is the original schema. Everything after it is additive and
 * optional, so rows written before those columns existed keep working.
 */
export interface Pin {
  id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  price: string | null;
  availability: Availability | null;
  flavors: string | null;
  notes: string | null;
  created_at: string;

  neighborhood?: string | null;
  /** Comma-separated strengths, e.g. "3mg, 6mg". */
  strength?: string | null;
  /** `false` means someone checked and the store does not carry the product. */
  carries?: boolean | null;
  confirmations?: number | null;
  last_verified_at?: string | null;
  /** Store category carried over from the lead this sighting verified. */
  category?: string | null;
  /** Id of the unverified lead this sighting verified, e.g. "osm:node/123". */
  source?: string | null;

  /** Set by the API only when serving sample preview data. Never stored. */
  sample?: boolean;
  /** Client-only: optimistic row still waiting for the server. */
  pending?: boolean;
}

export interface NewPin {
  name: string;
  address?: string;
  lat: number;
  lng: number;
  price?: string;
  availability?: Availability;
  flavors?: string;
  notes?: string;
  strength?: string;
  carries?: boolean;
  category?: string;
  source?: string;
}

/** Body of POST /api/pins/[id]/verify. An empty body confirms the current status. */
export interface VerifyInput {
  availability?: Availability;
  carries?: boolean;
}

export type DataMode = "live" | "sample";

export const DATA_MODE_HEADER = "x-zap-data-mode";

export const PRICE_RANGES = [
  "$6 - $7",
  "$7 - $8",
  "$8 - $9",
  "$9 - $10",
  "$10 - $12",
  "$12 - $14",
  "$14+",
] as const;

export const STRENGTHS = ["3mg", "6mg"] as const;

export type PinStatus = Availability | "not_carried" | "unknown";

/** Single status used across markers, cards and filters. */
export function pinStatus(pin: Pick<Pin, "availability" | "carries">): PinStatus {
  if (pin.carries === false) return "not_carried";
  return pin.availability ?? "unknown";
}

export const STATUS_META: Record<
  PinStatus,
  { label: string; short: string; color: string; soft: string }
> = {
  in_stock: { label: "In stock", short: "In stock", color: "#2C9A5B", soft: "#E4F3EA" },
  limited: { label: "Limited", short: "Limited", color: "#D9971A", soft: "#FAF0D9" },
  out_of_stock: { label: "Out of stock", short: "Out", color: "#C4503C", soft: "#F8E6E1" },
  not_carried: { label: "Doesn't carry", short: "No", color: "#8B867C", soft: "#ECE9E3" },
  unknown: { label: "Stock unknown", short: "?", color: "#A29D93", soft: "#EFECE6" },
};

export function getDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

export interface LatLng {
  lat: number;
  lng: number;
}

/** One match from GET /api/geocode. */
export interface GeocodeResult {
  label: string;
  lat: number;
  lng: number;
  neighborhood: string | null;
}
