import { findNeighborhood } from "@/lib/neighborhoods";
import type { Availability, Pin } from "@/lib/types";

/**
 * Sample preview data, served only when no database is configured.
 *
 * These are NOT real stores and NOT real stock reports. Every row is named
 * "Sample Store", placed on a real street intersection rather than at a real
 * business, and flagged `sample: true` so the UI badges it everywhere. No
 * actual San Francisco store is ever shown with invented stock, flavors or
 * prices.
 */
interface SampleSpec {
  /** Real intersection, resolved against OpenStreetMap. */
  corner: string;
  lat: number;
  lng: number;
  price?: string;
  availability: Availability;
  carries?: boolean;
  flavors?: string;
  strength?: string;
  notes?: string;
  confirmations: number;
  /** Minutes before server start that the sample was "verified". */
  verifiedMinutesAgo: number;
  /** Minutes before server start that the sample was "created". */
  createdMinutesAgo: number;
}

const HOUR = 60;
const DAY = 24 * HOUR;

const SPECS: SampleSpec[] = [
  { corner: "24th St & Mission St", lat: 37.75224, lng: -122.41847, price: "$7 - $8", availability: "in_stock", flavors: "Cool Mint, Wintergreen, Citrus, Coffee", strength: "3mg, 6mg", notes: "Sample note: kept behind the counter, ask at the register.", confirmations: 6, verifiedMinutesAgo: 14, createdMinutesAgo: 9 * DAY },
  { corner: "16th St & Valencia St", lat: 37.76491, lng: -122.4219, price: "$8 - $9", availability: "in_stock", flavors: "Cool Mint, Peppermint, Spearmint", strength: "6mg", confirmations: 3, verifiedMinutesAgo: 3 * HOUR, createdMinutesAgo: 5 * DAY },
  { corner: "20th St & Folsom St", lat: 37.75891, lng: -122.41471, price: "$6 - $7", availability: "limited", flavors: "Wintergreen, Smooth", strength: "3mg", notes: "Sample note: only a couple of cans left on the shelf.", confirmations: 1, verifiedMinutesAgo: 26 * HOUR, createdMinutesAgo: 4 * DAY },
  { corner: "Chestnut St & Fillmore St", lat: 37.80083, lng: -122.43625, price: "$10 - $12", availability: "in_stock", flavors: "Cool Mint, Citrus, Menthol, Smooth", strength: "3mg, 6mg", confirmations: 4, verifiedMinutesAgo: 48, createdMinutesAgo: 12 * DAY },
  { corner: "Union St & Fillmore St", lat: 37.7971, lng: -122.4355, price: "$12 - $14", availability: "limited", flavors: "Peppermint, Coffee", strength: "6mg", confirmations: 2, verifiedMinutesAgo: 2 * DAY, createdMinutesAgo: 6 * DAY },
  { corner: "Columbus Ave & Union St", lat: 37.80032, lng: -122.41023, price: "$9 - $10", availability: "in_stock", flavors: "Cool Mint, Spearmint, Cinnamon, Original", strength: "3mg, 6mg", notes: "Sample note: open late on weekends.", confirmations: 5, verifiedMinutesAgo: 5 * HOUR, createdMinutesAgo: 8 * DAY },
  { corner: "Grant Ave & Jackson St", lat: 37.79603, lng: -122.40666, price: "$8 - $9", availability: "out_of_stock", flavors: "Wintergreen", strength: "6mg", notes: "Sample note: restock expected later in the week.", confirmations: 2, verifiedMinutesAgo: 7 * HOUR, createdMinutesAgo: 3 * DAY },
  { corner: "Hayes St & Gough St", lat: 37.77689, lng: -122.42299, price: "$10 - $12", availability: "in_stock", flavors: "Cool Mint, Peppermint, Citrus, Coffee, Smooth", strength: "3mg, 6mg", confirmations: 7, verifiedMinutesAgo: 31, createdMinutesAgo: 14 * DAY },
  { corner: "Folsom St & 7th St", lat: 37.77677, lng: -122.40787, price: "$7 - $8", availability: "in_stock", flavors: "Wintergreen, Spearmint, Classic", strength: "6mg", confirmations: 3, verifiedMinutesAgo: 9 * HOUR, createdMinutesAgo: 2 * DAY },
  { corner: "Townsend St & 4th St", lat: 37.77712, lng: -122.39502, price: "$9 - $10", availability: "limited", flavors: "Cool Mint, Menthol", strength: "3mg", confirmations: 1, verifiedMinutesAgo: 20 * HOUR, createdMinutesAgo: 20 * HOUR },
  { corner: "Castro St & 18th St", lat: 37.76089, lng: -122.43501, price: "$8 - $9", availability: "in_stock", flavors: "Cool Mint, Citrus, Cinnamon, Peppermint", strength: "3mg, 6mg", confirmations: 4, verifiedMinutesAgo: 2 * HOUR, createdMinutesAgo: 7 * DAY },
  { corner: "Haight St & Ashbury St", lat: 37.77002, lng: -122.44696, price: "$9 - $10", availability: "in_stock", flavors: "Spearmint, Wintergreen, Coffee, Original", strength: "6mg", notes: "Sample note: cash only under $10.", confirmations: 5, verifiedMinutesAgo: 4 * HOUR, createdMinutesAgo: 11 * DAY },
  { corner: "Haight St & Fillmore St", lat: 37.77211, lng: -122.43046, price: "$7 - $8", availability: "in_stock", flavors: "Cool Mint, Wintergreen, Menthol", strength: "3mg, 6mg", confirmations: 2, verifiedMinutesAgo: 16 * HOUR, createdMinutesAgo: 3 * DAY },
  { corner: "Judah St & 46th Ave", lat: 37.76044, lng: -122.50595, price: "$6 - $7", availability: "in_stock", flavors: "Wintergreen, Peppermint, Classic, Smooth", strength: "6mg", confirmations: 3, verifiedMinutesAgo: 6 * HOUR, createdMinutesAgo: 10 * DAY },
  { corner: "Noriega St & 32nd Ave", lat: 37.75363, lng: -122.49041, price: "$7 - $8", availability: "limited", flavors: "Cool Mint, Original", strength: "3mg", confirmations: 1, verifiedMinutesAgo: 3 * DAY, createdMinutesAgo: 3 * DAY },
  { corner: "Irving St & 9th Ave", lat: 37.76405, lng: -122.46634, price: "$8 - $9", availability: "in_stock", flavors: "Cool Mint, Spearmint, Citrus, Coffee", strength: "3mg, 6mg", confirmations: 4, verifiedMinutesAgo: 75, createdMinutesAgo: 6 * DAY },
  { corner: "Sansome St & Sacramento St", lat: 37.794, lng: -122.40134, price: "$12 - $14", availability: "in_stock", flavors: "Cool Mint, Peppermint, Smooth", strength: "3mg, 6mg", notes: "Sample note: closed weekends.", confirmations: 2, verifiedMinutesAgo: 22 * HOUR, createdMinutesAgo: 5 * DAY },
  { corner: "Fillmore St & California St", lat: 37.78891, lng: -122.43385, price: "$14+", availability: "in_stock", flavors: "Cool Mint, Citrus, Menthol", strength: "3mg", confirmations: 2, verifiedMinutesAgo: 30 * HOUR, createdMinutesAgo: 9 * DAY },
  { corner: "Polk St & California St", lat: 37.79059, lng: -122.4207, price: "$8 - $9", availability: "in_stock", flavors: "Wintergreen, Cool Mint, Cinnamon, Coffee, Classic", strength: "3mg, 6mg", confirmations: 6, verifiedMinutesAgo: 22, createdMinutesAgo: 13 * DAY },
  { corner: "Larkin St & Eddy St", lat: 37.78332, lng: -122.41754, price: "$6 - $7", availability: "limited", flavors: "Wintergreen, Original", strength: "6mg", confirmations: 1, verifiedMinutesAgo: 11 * HOUR, createdMinutesAgo: 2 * DAY },
  { corner: "Hyde St & Pine St", lat: 37.79005, lng: -122.41722, availability: "out_of_stock", carries: false, notes: "Sample note: owner says they don't stock nicotine pouches.", confirmations: 3, verifiedMinutesAgo: 4 * DAY, createdMinutesAgo: 4 * DAY },
  { corner: "Clement St & 6th Ave", lat: 37.78296, lng: -122.46443, price: "$7 - $8", availability: "in_stock", flavors: "Cool Mint, Spearmint, Wintergreen, Smooth", strength: "3mg, 6mg", confirmations: 5, verifiedMinutesAgo: 95, createdMinutesAgo: 8 * DAY },
  { corner: "Geary Blvd & 25th Ave", lat: 37.7801, lng: -122.48475, price: "$8 - $9", availability: "out_of_stock", flavors: "Cool Mint, Peppermint", strength: "6mg", confirmations: 1, verifiedMinutesAgo: 28 * HOUR, createdMinutesAgo: 6 * DAY },
  { corner: "24th St & Castro St", lat: 37.75129, lng: -122.43411, price: "$10 - $12", availability: "in_stock", flavors: "Cool Mint, Citrus, Coffee", strength: "3mg", confirmations: 3, verifiedMinutesAgo: 8 * HOUR, createdMinutesAgo: 4 * DAY },
  { corner: "Cortland Ave & Andover St", lat: 37.73906, lng: -122.41649, price: "$9 - $10", availability: "limited", flavors: "Wintergreen, Menthol", strength: "6mg", confirmations: 1, verifiedMinutesAgo: 5 * DAY, createdMinutesAgo: 5 * DAY },
  { corner: "18th St & Connecticut St", lat: 37.76252, lng: -122.3975, price: "$9 - $10", availability: "in_stock", flavors: "Cool Mint, Peppermint, Cinnamon", strength: "3mg, 6mg", confirmations: 2, verifiedMinutesAgo: 13 * HOUR, createdMinutesAgo: 2 * DAY },
  { corner: "3rd St & 22nd St", lat: 37.75794, lng: -122.38833, price: "$8 - $9", availability: "in_stock", flavors: "Spearmint, Citrus, Classic, Original", strength: "6mg", confirmations: 3, verifiedMinutesAgo: 110, createdMinutesAgo: 7 * DAY },
  { corner: "Mission St & Geneva Ave", lat: 37.71646, lng: -122.44105, price: "$6 - $7", availability: "in_stock", flavors: "Wintergreen, Cool Mint, Peppermint, Smooth", strength: "3mg, 6mg", confirmations: 4, verifiedMinutesAgo: 19 * HOUR, createdMinutesAgo: 9 * DAY },
  { corner: "3rd St & Palou Ave", lat: 37.73402, lng: -122.39099, price: "$7 - $8", availability: "out_of_stock", flavors: "Wintergreen", strength: "6mg", confirmations: 1, verifiedMinutesAgo: 2 * DAY, createdMinutesAgo: 2 * DAY },
  { corner: "Divisadero St & Hayes St", lat: 37.775, lng: -122.43782, price: "$9 - $10", availability: "in_stock", flavors: "Cool Mint, Coffee, Cinnamon, Menthol", strength: "3mg, 6mg", confirmations: 5, verifiedMinutesAgo: 40, createdMinutesAgo: 10 * DAY },
  { corner: "Hyde St & Union St", lat: 37.7992, lng: -122.41907, price: "$10 - $12", availability: "limited", flavors: "Peppermint, Smooth", strength: "3mg", confirmations: 1, verifiedMinutesAgo: 36 * HOUR, createdMinutesAgo: 36 * HOUR },
  { corner: "Diamond St & Chenery St", lat: 37.73451, lng: -122.43389, availability: "out_of_stock", carries: false, notes: "Sample note: checked the counter and the cooler, none carried.", confirmations: 2, verifiedMinutesAgo: 6 * DAY, createdMinutesAgo: 6 * DAY },
  { corner: "West Portal Ave & Vicente St", lat: 37.73974, lng: -122.467, price: "$10 - $12", availability: "in_stock", flavors: "Cool Mint, Spearmint, Citrus", strength: "3mg", confirmations: 2, verifiedMinutesAgo: 27 * HOUR, createdMinutesAgo: 5 * DAY },
  { corner: "Taraval St & 19th Ave", lat: 37.74306, lng: -122.47566, price: "$7 - $8", availability: "in_stock", flavors: "Wintergreen, Cool Mint, Classic", strength: "6mg", confirmations: 3, verifiedMinutesAgo: 10 * HOUR, createdMinutesAgo: 8 * DAY },
  { corner: "Ocean Ave & Miramar Ave", lat: 37.72433, lng: -122.45821, price: "$6 - $7", availability: "in_stock", flavors: "Cool Mint, Wintergreen, Coffee", strength: "3mg, 6mg", confirmations: 2, verifiedMinutesAgo: 15 * HOUR, createdMinutesAgo: 3 * DAY },
  { corner: "16th St & 3rd St", lat: 37.76692, lng: -122.38911, price: "$12 - $14", availability: "in_stock", flavors: "Cool Mint, Citrus, Smooth", strength: "3mg", confirmations: 1, verifiedMinutesAgo: 44 * HOUR, createdMinutesAgo: 44 * HOUR },
];

export const SAMPLE_ID_PREFIX = "sample-";

/** Builds the sample set with timestamps relative to `now`, newest first. */
export function buildSamplePins(now: number = Date.now()): Pin[] {
  return SPECS.map((spec, index): Pin => {
    const short = spec.corner.replace(/ (St|Ave|Blvd)\b/g, "");
    return {
      id: `${SAMPLE_ID_PREFIX}${String(index + 1).padStart(2, "0")}`,
      name: `Sample Store · ${short}`,
      address: `${spec.corner} · sample location`,
      lat: spec.lat,
      lng: spec.lng,
      price: spec.price ?? null,
      availability: spec.availability,
      flavors: spec.flavors ?? null,
      notes: spec.notes ?? null,
      created_at: new Date(now - spec.createdMinutesAgo * 60_000).toISOString(),
      neighborhood: findNeighborhood(spec.lat, spec.lng)?.short ?? null,
      strength: spec.strength ?? null,
      carries: spec.carries ?? true,
      confirmations: spec.confirmations,
      last_verified_at: new Date(now - spec.verifiedMinutesAgo * 60_000).toISOString(),
      category: null,
      source: null,
      sample: true,
    };
  }).sort((a, b) => b.created_at.localeCompare(a.created_at));
}
