import type { Pin } from "./types";

/** Kinds of real stores that are plausible places to check. Nothing here implies they carry the product. */
export type StoreCategory = "convenience" | "tobacco" | "alcohol" | "fuel";

export const STORE_CATEGORIES: readonly StoreCategory[] = [
  "convenience",
  "tobacco",
  "alcohol",
  "fuel",
];

export const CATEGORY_LABEL: Record<StoreCategory, string> = {
  convenience: "Convenience Store",
  tobacco: "Smoke Shop",
  alcohol: "Liquor Store",
  fuel: "Gas Station",
};

export function categoryLabel(category: string | null | undefined): string | null {
  if (!category) return null;
  return (CATEGORY_LABEL as Record<string, string>)[category] ?? null;
}

export type CandidateSource = "osm" | "google";

/**
 * An unverified lead: a real store from a public map source that nobody has
 * checked yet. It carries only what the source states — never stock, flavors
 * or prices.
 */
export interface Candidate {
  /** Stable source reference, e.g. `osm:node/123` or `google:ChIJ…`. */
  id: string;
  source: CandidateSource;
  name: string;
  category: StoreCategory;
  lat: number;
  lng: number;
  /** Street address when the source has one tagged; otherwise `null`. */
  address: string | null;
  /** Opening hours exactly as written in the source, if present. */
  openingHours?: string;
}

export const UNVERIFIED_LABEL = "Unverified — Needs Scout Check";

export function candidateSourceName(candidate: Candidate): string {
  switch (candidate.source) {
    case "osm":
      return "OpenStreetMap";
    case "google":
      return "Google Maps";
    default: {
      const unreachable: never = candidate.source;
      return unreachable;
    }
  }
}

export function candidateSourceUrl(candidate: Candidate): string {
  const ref = candidate.id.slice(candidate.id.indexOf(":") + 1);
  switch (candidate.source) {
    case "osm":
      return `https://www.openstreetmap.org/${ref}`;
    case "google":
      return `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(ref)}`;
    default: {
      const unreachable: never = candidate.source;
      return unreachable;
    }
  }
}

export type CandidatesStatus = "live" | "cached" | "stale" | "seed" | "unavailable";

export interface SourceReport {
  source: CandidateSource;
  status: "ok" | "stale" | "seed" | "error" | "disabled";
  count: number;
  /** When this source's data was fetched (for the seed: when it was generated). */
  fetchedAt: string | null;
  /** Only set for the bundled seed: whether it holds every store the source lists. */
  coverage?: "partial" | "full";
  detail?: string;
}

export interface CandidatesMeta {
  status: CandidatesStatus;
  /** A live refresh is still running; ask again in a few seconds. */
  refreshing: boolean;
  fetchedAt: string | null;
  /** Leads found before removing stores that already have a verified sighting. */
  total: number;
  alreadyVerified: number;
  sources: SourceReport[];
  attribution: string[];
}

export interface CandidatesResponse {
  candidates: Candidate[];
  meta: CandidatesMeta;
}

const SNAPSHOT_MONTH = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/** "Dec 2026" for the day a snapshot was generated, or null when it is unknown. */
function snapshotMonth(generatedAt: string | null): string | null {
  const time = generatedAt ? Date.parse(generatedAt) : NaN;
  return Number.isNaN(time) ? null : SNAPSHOT_MONTH.format(time);
}

/**
 * One line saying how many leads are shown and where they came from. Data that
 * is not live says so: a bundled snapshot is named as one, with its age, and
 * an incomplete one is called partial.
 */
export function leadSourceSummary(meta: CandidatesMeta | null, count: number): string {
  if (!meta) return "Loading real SF stores…";
  const stores = `${count} real ${count === 1 ? "store" : "stores"}`;
  switch (meta.status) {
    case "live":
    case "cached":
      return `${stores} · OpenStreetMap`;
    case "stale":
      return `${stores} · cached OpenStreetMap data`;
    case "seed": {
      const osm = meta.sources.find((report) => report.source === "osm");
      const snapshot = osm?.coverage === "partial" ? "partial OSM snapshot" : "OSM snapshot";
      const month = snapshotMonth(osm?.fetchedAt ?? meta.fetchedAt);
      return `${stores} · ${snapshot}${month ? `, ${month}` : ""}`;
    }
    case "unavailable":
      return "Lead sources are unavailable right now";
    default: {
      const unreachable: never = meta.status;
      return unreachable;
    }
  }
}

// ── Matching leads to verified sightings ─────────────────────────────────────

const SAME_SPOT_METERS = 15;
const SAME_NAME_METERS = 120;

export function normalizeStoreName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function storeNamesMatch(a: string, b: string): boolean {
  const na = normalizeStoreName(a);
  const nb = normalizeStoreName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) return true;
  const ta = new Set(na.split(" "));
  const tb = new Set(nb.split(" "));
  let shared = 0;
  for (const token of ta) if (tb.has(token)) shared += 1;
  return shared / (ta.size + tb.size - shared) >= 0.5;
}

const METERS_PER_DEG_LAT = 111_320;

/** Fast flat-earth distance; accurate to well under a meter at city scale. */
function approxMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = (lat2 - lat1) * METERS_PER_DEG_LAT;
  const dLng = (lng2 - lng1) * METERS_PER_DEG_LAT * Math.cos((lat1 * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}

type VerifiedStore = Pick<Pin, "name" | "lat" | "lng"> & { source_ref?: string | null };

function isNearbyNamesake(
  candidate: Pick<Candidate, "name" | "lat" | "lng">,
  store: Pick<Pin, "name" | "lat" | "lng">
): boolean {
  if (Math.abs(store.lat - candidate.lat) > 0.0015) return false;
  const meters = approxMeters(candidate.lat, candidate.lng, store.lat, store.lng);
  return meters <= SAME_NAME_METERS && storeNamesMatch(candidate.name, store.name);
}

function isVerifiedBy(candidate: Candidate, store: VerifiedStore): boolean {
  if (store.source_ref && store.source_ref === candidate.id) return true;
  if (isNearbyNamesake(candidate, store)) return true;
  // A sighting that names its source record verified exactly that store, so a
  // different record a few meters away is the shop next door, not a duplicate.
  if (store.source_ref) return false;
  return approxMeters(candidate.lat, candidate.lng, store.lat, store.lng) <= SAME_SPOT_METERS;
}

/**
 * Drops leads that already have a verified sighting: the same source record,
 * the same name nearby, or (for sightings without a source record) the same spot.
 */
export function excludeVerified(candidates: Candidate[], verified: VerifiedStore[]): Candidate[] {
  if (verified.length === 0) return candidates;
  return candidates.filter((candidate) => !verified.some((store) => isVerifiedBy(candidate, store)));
}

/**
 * Adds `extra` leads that are not already present in `primary` (which wins on
 * conflicts). Two source records only count as one store when their names
 * agree; neighbors with different names both stay on the radar.
 */
export function mergeCandidates(primary: Candidate[], extra: Candidate[]): Candidate[] {
  if (extra.length === 0) return primary;
  const merged = [...primary];
  for (const candidate of extra) {
    if (!primary.some((existing) => isNearbyNamesake(candidate, existing))) merged.push(candidate);
  }
  return merged;
}
