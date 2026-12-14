export type Availability = "in_stock" | "limited" | "out_of_stock";

export const AVAILABILITIES: readonly Availability[] = [
  "in_stock",
  "limited",
  "out_of_stock",
];

/**
 * A verified sighting. The first ten fields are the original `pins` columns;
 * everything after is additive and optional so legacy rows keep working.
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

  /** When stock was last confirmed by a check-in. Falls back to `created_at`. */
  last_verified_at?: string | null;
  /** `false` means a scout confirmed the store does not sell the product at all. */
  carries?: boolean | null;
  /** Store category, when the sighting came from a scout-radar lead. */
  category?: string | null;
  /** Provenance of the lead this sighting verified, e.g. `osm:node/123`. */
  source_ref?: string | null;
  /** The scout who dropped this pin. Null for pins from before scout accounts. */
  scout_id?: string | null;
  /** That scout's handle, joined in by the API. */
  scout_handle?: string | null;

  /** Client-side only: bundled sample data, never real stock. */
  sample?: boolean;
  /** Client-side only: saved in this browser because no database is connected. */
  local?: boolean;
  /** Client-side only: optimistic row that the server has not confirmed yet. */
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
  carries?: boolean;
  category?: string;
  source_ref?: string;
}

export interface CheckIn {
  id: string;
  pin_id: string;
  availability: Availability;
  carries?: boolean | null;
  created_at: string;
  /** Who checked in. Null for check-ins from before scout accounts. */
  scout_id?: string | null;
  scout_handle?: string | null;
  sample?: boolean;
}

/** What a one-tap check-in reports. `not_carried` is stored as out of stock + `carries: false`. */
export type CheckInReport = Availability | "not_carried";

export const PRICE_RANGES = [
  "$6 - $7",
  "$7 - $8",
  "$8 - $9",
  "$9 - $10",
  "$10 - $12",
  "$12 - $14",
  "$14+",
] as const;

export type PriceRange = (typeof PRICE_RANGES)[number];

/** An address match from `GET /api/geocode`. */
export interface GeocodeResult {
  label: string;
  lat: number;
  lng: number;
  neighborhood: string | null;
}

export interface LatLng {
  lat: number;
  lng: number;
}

export type PinsSource = "postgres" | "sample";

export const PINS_SOURCE_HEADER = "x-pins-source";

export function getDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}
