import type { Pin } from "./types";
import { distanceMeters } from "./utils";

export type CandidateCategory =
  | "convenience"
  | "smoke_shop"
  | "gas_station"
  | "liquor_store";

export type CandidateSource = "osm" | "google";

/**
 * An unverified lead: a real San Francisco store nobody has checked yet.
 *
 * Deliberately has no flavor, price or stock fields. Those only ever exist on
 * verified sightings, so a lead can never be displayed as if it carried
 * anything.
 */
export interface Candidate {
  /** Stable id, e.g. "osm:node/123456". Stored on the pin that verifies it. */
  id: string;
  source: CandidateSource;
  /** Link back to the source record. */
  sourceUrl: string;
  name: string;
  category: CandidateCategory;
  /** Street address when the source has one; never guessed. */
  address: string | null;
  lat: number;
  lng: number;
  neighborhood: string | null;
}

export type SourceStatus = "live" | "cached" | "snapshot" | "unavailable" | "disabled";

export interface CandidateSourceMeta {
  id: CandidateSource;
  label: string;
  attribution: string;
  status: SourceStatus;
  /** When the data was retrieved from the source. */
  fetchedAt: string | null;
  count: number;
  detail?: string;
}

export interface CandidatesResponse {
  candidates: Candidate[];
  meta: {
    generatedAt: string;
    sources: CandidateSourceMeta[];
    /** Leads dropped because a verified sighting already covers that store. */
    alreadyVerified: number;
  };
}

export const CATEGORY_META: Record<
  CandidateCategory,
  { label: string; plural: string; short: string }
> = {
  convenience: { label: "Convenience Store", plural: "Convenience stores", short: "Convenience" },
  smoke_shop: { label: "Smoke Shop", plural: "Smoke shops", short: "Smoke shop" },
  gas_station: { label: "Gas Station", plural: "Gas stations", short: "Gas" },
  liquor_store: { label: "Liquor Store", plural: "Liquor stores", short: "Liquor" },
};

export const CATEGORY_ORDER: CandidateCategory[] = [
  "convenience",
  "smoke_shop",
  "liquor_store",
  "gas_station",
];

export const SOURCE_LABEL: Record<CandidateSource, string> = {
  osm: "OpenStreetMap",
  google: "Google Places",
};

export const UNVERIFIED_LABEL = "Unverified — Needs Check";

const NOISE_WORDS = new Set([
  "the",
  "and",
  "of",
  "sf",
  "san",
  "francisco",
  "inc",
  "llc",
  "co",
  "store",
  "stores",
  "shop",
  "market",
  "mart",
  "grocery",
  "groceries",
  "food",
  "foods",
  "liquor",
  "liquors",
  "deli",
  "station",
]);

function nameTokens(name: string): string[] {
  const all = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean);
  const meaningful = all.filter((t) => !NOISE_WORDS.has(t));
  return meaningful.length ? meaningful : all;
}

/** Loose name match that tolerates "Joe's Market" vs "Joes Market & Deli". */
export function namesMatch(a: string, b: string): boolean {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (!ta.length || !tb.length) return false;
  const ja = ta.join("");
  const jb = tb.join("");
  if (ja === jb) return true;
  if (ja.length >= 4 && jb.length >= 4 && (ja.includes(jb) || jb.includes(ja))) return true;
  const setB = new Set(tb);
  const shared = ta.filter((t) => setB.has(t)).length;
  const union = new Set([...ta, ...tb]).size;
  return shared / union >= 0.5;
}

/** Same storefront for any name. */
const SAME_SPOT_METERS = 12;
/** Same store when the names also agree. */
const SAME_NAME_METERS = 130;

/** True when a verified sighting already covers this lead. */
export function isCoveredBy(candidate: Candidate, pin: Pin): boolean {
  if (pin.sample) return false;
  if (pin.source && pin.source === candidate.id) return true;
  // Cheap reject before the trig: 0.002° is roughly 180–220 m here.
  if (Math.abs(pin.lat - candidate.lat) > 0.002 || Math.abs(pin.lng - candidate.lng) > 0.002) {
    return false;
  }
  const meters = distanceMeters(pin.lat, pin.lng, candidate.lat, candidate.lng);
  if (meters <= SAME_SPOT_METERS) return true;
  return meters <= SAME_NAME_METERS && namesMatch(pin.name, candidate.name);
}

/**
 * Drops leads that a verified sighting already covers, so a store is never
 * shown in both tiers. Sample preview pins never hide real leads.
 */
export function excludeVerified(candidates: Candidate[], pins: Pin[]): Candidate[] {
  const real = pins.filter((p) => !p.sample);
  if (!real.length) return candidates;
  return candidates.filter((c) => !real.some((p) => isCoveredBy(c, p)));
}

/** Merges sources, keeping the first record when two describe the same store. */
export function mergeCandidates(...lists: Candidate[][]): Candidate[] {
  const merged: Candidate[] = [];
  for (const list of lists) {
    for (const candidate of list) {
      const duplicate = merged.some((existing) => {
        if (
          Math.abs(existing.lat - candidate.lat) > 0.002 ||
          Math.abs(existing.lng - candidate.lng) > 0.002
        ) {
          return false;
        }
        const meters = distanceMeters(existing.lat, existing.lng, candidate.lat, candidate.lng);
        return (
          meters <= SAME_SPOT_METERS ||
          (meters <= SAME_NAME_METERS && namesMatch(existing.name, candidate.name))
        );
      });
      if (!duplicate) merged.push(candidate);
    }
  }
  return merged;
}
