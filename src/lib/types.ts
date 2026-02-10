export type Availability = "in_stock" | "limited" | "out_of_stock";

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
}

export const PRICE_RANGES = [
  "$6 - $7",
  "$7 - $8",
  "$8 - $9",
  "$9 - $10",
  "$10 - $12",
  "$12 - $14",
  "$14+",
] as const;

export function getDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}
