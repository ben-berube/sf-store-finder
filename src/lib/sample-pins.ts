import type { Availability, CheckIn, Pin } from "./types";

/**
 * SAMPLE PREVIEW DATA — shown only when no Postgres database is connected.
 *
 * Every store name below is invented and every price, flavor and stock status
 * is made up so the interface can be explored without a database. None of it
 * describes a real business. The UI badges each of these as sample data and
 * never mixes them with real sightings: as soon as `POSTGRES_URL` is set, this
 * file is not used at all.
 */

export const SAMPLE_DATA_LABEL = "Sample Preview Data (connect Postgres for live sightings)";

const SAMPLE_NOTE = "Sample entry — not a real sighting.";

interface SampleSpec {
  name: string;
  /** Cross streets, so the entry never points at a real storefront address. */
  address: string;
  lat: number;
  lng: number;
  price: string | null;
  flavors: string[];
  note?: string;
  carries?: boolean;
  /** Stock history, newest first: [hours ago, status]. */
  history: Array<[number, Availability]>;
}

const SPECS: SampleSpec[] = [
  { name: "Mission Moon Market", address: "24th St & Mission St", lat: 37.7522, lng: -122.4184, price: "$6 - $7", flavors: ["Cool Mint", "Wintergreen", "Citrus", "Coffee"], note: "Behind the counter, ask for it.", history: [[0.4, "in_stock"], [26, "in_stock"], [70, "limited"]] },
  { name: "Valencia Afterglow Corner", address: "16th St & Valencia St", lat: 37.7649, lng: -122.4219, price: "$7 - $8", flavors: ["Cool Mint", "Peppermint", "Spearmint"], note: "Open late on weekends.", history: [[3, "in_stock"], [50, "in_stock"]] },
  { name: "Folsom Night Shift Liquor", address: "20th St & Folsom St", lat: 37.7586, lng: -122.4146, price: "$7 - $8", flavors: ["Wintergreen", "Smooth"], history: [[30, "limited"], [120, "in_stock"]] },
  { name: "Chestnut Glow Grocery", address: "Chestnut St & Fillmore St", lat: 37.8006, lng: -122.436, price: "$12 - $14", flavors: ["Cool Mint", "Citrus", "Menthol", "Cinnamon"], note: "3mg and 6mg.", history: [[1.5, "in_stock"], [22, "in_stock"], [96, "in_stock"]] },
  { name: "Union Lantern Deli", address: "Union St & Fillmore St", lat: 37.7973, lng: -122.4353, price: "$10 - $12", flavors: ["Peppermint", "Coffee"], history: [[9, "limited"], [60, "in_stock"]] },
  { name: "Columbus Neon Pantry", address: "Columbus Ave & Union St", lat: 37.8003, lng: -122.41, price: "$9 - $10", flavors: ["Cool Mint", "Spearmint", "Cinnamon"], history: [[5, "in_stock"], [40, "limited"], [160, "in_stock"]] },
  { name: "Octavia Fogline Market", address: "Hayes St & Octavia St", lat: 37.7765, lng: -122.4243, price: "$10 - $12", flavors: ["Cool Mint", "Citrus", "Smooth"], history: [[0.2, "in_stock"], [28, "in_stock"]] },
  { name: "Eighth & Folsom Late Mart", address: "8th St & Folsom St", lat: 37.7755, lng: -122.41, price: "$8 - $9", flavors: ["Wintergreen", "Peppermint", "Original", "Classic"], note: "Open past midnight.", history: [[2, "in_stock"], [20, "in_stock"], [44, "out_of_stock"]] },
  { name: "Sixth Street Signal Smoke", address: "6th St & Folsom St", lat: 37.7787, lng: -122.4065, price: "$7 - $8", flavors: ["Cool Mint", "Menthol"], history: [[14, "out_of_stock"], [38, "limited"], [90, "in_stock"]] },
  { name: "Castro Glowstick Corner", address: "18th St & Castro St", lat: 37.7609, lng: -122.435, price: "$9 - $10", flavors: ["Cool Mint", "Citrus", "Coffee", "Cinnamon"], history: [[6, "in_stock"], [75, "in_stock"]] },
  { name: "Masonic Haze Market", address: "Haight St & Masonic Ave", lat: 37.7702, lng: -122.4453, price: "$9 - $10", flavors: ["Spearmint", "Wintergreen"], history: [[11, "limited"], [55, "in_stock"]] },
  { name: "Lower Haight Lamplight Liquor", address: "Haight St & Fillmore St", lat: 37.772, lng: -122.4308, price: "$8 - $9", flavors: ["Cool Mint", "Peppermint", "Citrus"], history: [[4, "in_stock"], [33, "in_stock"]] },
  { name: "Great Highway Foghorn Mart", address: "Irving St & 46th Ave", lat: 37.7625, lng: -122.5055, price: "$6 - $7", flavors: ["Cool Mint", "Wintergreen", "Smooth"], note: "Cash discount.", history: [[7, "in_stock"], [48, "in_stock"], [200, "limited"]] },
  { name: "Noriega Dusk Grocery", address: "Noriega St & 33rd Ave", lat: 37.7538, lng: -122.4912, price: "$7 - $8", flavors: ["Peppermint", "Coffee"], history: [[52, "in_stock"]] },
  { name: "Ninth & Irving Night Owl", address: "9th Ave & Irving St", lat: 37.7642, lng: -122.4663, price: "$8 - $9", flavors: ["Cool Mint", "Spearmint", "Menthol"], history: [[1, "limited"], [25, "in_stock"]] },
  { name: "Sacramento Street Ticker Shop", address: "Kearny St & Sacramento St", lat: 37.7935, lng: -122.4042, price: "$12 - $14", flavors: ["Cool Mint", "Citrus"], note: "Closed on weekends.", history: [[18, "in_stock"], [66, "in_stock"]] },
  { name: "Hyde Cable Corner", address: "California St & Hyde St", lat: 37.791, lng: -122.4172, price: "$10 - $12", flavors: ["Wintergreen", "Cinnamon", "Classic"], history: [[8, "in_stock"], [100, "limited"]] },
  { name: "Eddy Street All-Nighter", address: "Eddy St & Leavenworth St", lat: 37.7838, lng: -122.414, price: "$6 - $7", flavors: ["Cool Mint", "Wintergreen", "Peppermint", "Original"], note: "Open 24 hours.", history: [[0.8, "in_stock"], [12, "in_stock"], [36, "in_stock"]] },
  { name: "Clement Paper Lantern Market", address: "Clement St & 6th Ave", lat: 37.783, lng: -122.4645, price: "$7 - $8", flavors: ["Spearmint", "Citrus", "Smooth"], history: [[16, "in_stock"], [80, "in_stock"]] },
  { name: "Geary Fogbank Liquor", address: "Geary Blvd & 25th Ave", lat: 37.78, lng: -122.485, price: "$8 - $9", flavors: ["Cool Mint"], history: [[45, "limited"], [150, "in_stock"]] },
  { name: "Connecticut Hilltop Pantry", address: "18th St & Connecticut St", lat: 37.7625, lng: -122.3975, price: "$10 - $12", flavors: ["Peppermint", "Coffee", "Cinnamon"], history: [[10, "in_stock"], [58, "in_stock"]] },
  { name: "Third Street Drydock Deli", address: "22nd St & 3rd St", lat: 37.758, lng: -122.3885, price: "$9 - $10", flavors: ["Cool Mint", "Menthol"], history: [[21, "out_of_stock"], [47, "limited"]] },
  { name: "Cortland Porchlight Market", address: "Cortland Ave & Andover St", lat: 37.7392, lng: -122.4165, price: "$8 - $9", flavors: ["Wintergreen", "Citrus", "Classic"], history: [[13, "in_stock"], [85, "in_stock"]] },
  { name: "Geneva Crossing Mart", address: "Mission St & Geneva Ave", lat: 37.7165, lng: -122.441, price: "$6 - $7", flavors: ["Cool Mint", "Wintergreen"], history: [[27, "in_stock"], [110, "in_stock"]] },
  { name: "Noe Street Sundown Grocery", address: "24th St & Noe St", lat: 37.7513, lng: -122.433, price: "$12 - $14", flavors: ["Spearmint", "Smooth"], history: [[19, "limited"], [72, "in_stock"]] },
  { name: "Polk Street Marquee Market", address: "Polk St & Union St", lat: 37.7986, lng: -122.4222, price: "$14+", flavors: ["Cool Mint", "Peppermint", "Citrus", "Coffee", "Cinnamon"], note: "Widest selection, top-shelf price.", history: [[2.5, "in_stock"], [31, "in_stock"]] },
  { name: "Palou Avenue Corner Stop", address: "3rd St & Palou Ave", lat: 37.734, lng: -122.3907, price: null, flavors: [], carries: false, note: "Clerk says they don't stock it.", history: [[34, "out_of_stock"]] },
  { name: "West Portal Tunnel Light Market", address: "West Portal Ave & Vicente St", lat: 37.7388, lng: -122.4682, price: "$9 - $10", flavors: ["Peppermint", "Wintergreen"], history: [[23, "in_stock"], [140, "in_stock"]] },
];

const HOUR = 3_600_000;

function sampleId(index: number): string {
  return `sample-${String(index + 1).padStart(2, "0")}`;
}

function iso(now: number, hoursAgo: number): string {
  return new Date(now - hoursAgo * HOUR).toISOString();
}

/** Timestamps are relative to `now` so the preview always has a mix of fresh and older entries. */
export function buildSamplePins(now: number): Pin[] {
  return SPECS.map((spec, index) => {
    const [latestHours, latestStatus] = spec.history[0];
    const oldestHours = spec.history[spec.history.length - 1][0];
    return {
      id: sampleId(index),
      name: spec.name,
      address: `${spec.address} (sample)`,
      lat: spec.lat,
      lng: spec.lng,
      price: spec.price,
      availability: latestStatus,
      flavors: spec.flavors.length > 0 ? spec.flavors.join(", ") : null,
      notes: spec.note ? `${SAMPLE_NOTE} ${spec.note}` : SAMPLE_NOTE,
      created_at: iso(now, oldestHours),
      last_verified_at: iso(now, latestHours),
      carries: spec.carries ?? null,
      sample: true,
    };
  });
}

export function isSampleId(id: string): boolean {
  return id.startsWith("sample-");
}

export function buildSampleCheckins(pinId: string, now: number): CheckIn[] {
  const index = SPECS.findIndex((_, i) => sampleId(i) === pinId);
  if (index === -1) return [];
  const spec = SPECS[index];
  return spec.history.map(([hoursAgo, availability], i) => ({
    id: `${pinId}-checkin-${i}`,
    pin_id: pinId,
    availability,
    carries: spec.carries ?? null,
    created_at: iso(now, hoursAgo),
    sample: true,
  }));
}
