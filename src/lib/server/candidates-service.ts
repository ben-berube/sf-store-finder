import snapshot from "@/data/osm-candidates-snapshot.json";
import {
  excludeVerified,
  mergeCandidates,
  SOURCE_LABEL,
  type Candidate,
  type CandidateSource,
  type CandidateSourceMeta,
  type CandidatesResponse,
  type SourceStatus,
} from "@/lib/candidates";
import type { Pin } from "@/lib/types";
import { fetchGoogleCandidates, googlePlacesEnabled } from "./google-places";
import { fetchOverpassCandidates, parseOverpassElements, type OverpassElement } from "./overpass";

/** How long a successful fetch is served without asking the source again. */
const FRESH_MS: Record<CandidateSource, number> = {
  osm: 6 * 60 * 60 * 1000,
  google: 24 * 60 * 60 * 1000,
};
/** After a failure, wait this long before bothering the source again. */
const RETRY_AFTER_MS = 60 * 1000;

const ATTRIBUTION: Record<CandidateSource, string> = {
  osm: "© OpenStreetMap contributors (ODbL)",
  google: "© Google",
};

interface CacheEntry {
  candidates: Candidate[];
  fetchedAt: number;
}

interface SourceState {
  entry?: CacheEntry;
  inFlight?: Promise<CacheEntry>;
  failedAt?: number;
  failure?: string;
}

const globalCache = globalThis as typeof globalThis & {
  __zapCandidateSources?: Partial<Record<CandidateSource, SourceState>>;
};

function stateFor(source: CandidateSource): SourceState {
  const all = (globalCache.__zapCandidateSources ??= {});
  return (all[source] ??= {});
}

interface Loaded {
  candidates: Candidate[];
  status: SourceStatus;
  fetchedAt: string | null;
  detail?: string;
}

/**
 * Cache-first loader shared by both sources: serve a fresh entry, otherwise
 * refresh, and if the refresh fails fall back to the last good entry.
 */
async function load(
  source: CandidateSource,
  fetcher: () => Promise<Candidate[]>
): Promise<Loaded> {
  const state = stateFor(source);
  const now = Date.now();
  const cached = state.entry;

  if (cached && now - cached.fetchedAt < FRESH_MS[source]) {
    return {
      candidates: cached.candidates,
      status: "cached",
      fetchedAt: new Date(cached.fetchedAt).toISOString(),
    };
  }

  const recentlyFailed = state.failedAt !== undefined && now - state.failedAt < RETRY_AFTER_MS;
  if (!recentlyFailed) {
    try {
      state.inFlight ??= fetcher().then((candidates) => ({ candidates, fetchedAt: Date.now() }));
      const entry = await state.inFlight;
      state.entry = entry;
      state.failedAt = undefined;
      state.failure = undefined;
      return {
        candidates: entry.candidates,
        status: "live",
        fetchedAt: new Date(entry.fetchedAt).toISOString(),
      };
    } catch (error) {
      state.failedAt = Date.now();
      state.failure = error instanceof Error ? error.message : "Request failed";
    } finally {
      state.inFlight = undefined;
    }
  }

  if (cached) {
    return {
      candidates: cached.candidates,
      status: "cached",
      fetchedAt: new Date(cached.fetchedAt).toISOString(),
      detail: `${SOURCE_LABEL[source]} did not respond; showing the last successful fetch.`,
    };
  }
  return { candidates: [], status: "unavailable", fetchedAt: null, detail: state.failure };
}

/**
 * Real OSM data captured by `npm run snapshot:candidates`, used only when
 * Overpass is unreachable and nothing is cached. Ships empty: no snapshot is
 * better than an invented one.
 */
function osmSnapshot(): Loaded | null {
  const { fetchedAt, elements } = snapshot as {
    fetchedAt: string | null;
    elements: OverpassElement[];
  };
  if (!fetchedAt || !elements.length) return null;
  return {
    candidates: parseOverpassElements(elements),
    status: "snapshot",
    fetchedAt,
    detail: "OpenStreetMap did not respond; showing a saved snapshot.",
  };
}

function meta(source: CandidateSource, loaded: Loaded): CandidateSourceMeta {
  return {
    id: source,
    label: SOURCE_LABEL[source],
    attribution: ATTRIBUTION[source],
    status: loaded.status,
    fetchedAt: loaded.fetchedAt,
    count: loaded.candidates.length,
    detail: loaded.detail,
  };
}

/**
 * Unverified leads: real stores from OpenStreetMap (and optionally Google
 * Places) that no verified sighting covers yet.
 */
export async function getCandidates(verifiedPins: Pin[]): Promise<CandidatesResponse> {
  const [osmLive, google] = await Promise.all([
    load("osm", fetchOverpassCandidates),
    googlePlacesEnabled() ? load("google", fetchGoogleCandidates) : null,
  ]);

  const osm = osmLive.status === "unavailable" ? (osmSnapshot() ?? osmLive) : osmLive;
  const sources = [meta("osm", osm)];
  if (google) sources.push(meta("google", google));

  const merged = mergeCandidates(osm.candidates, google?.candidates ?? []);
  const candidates = excludeVerified(merged, verifiedPins);

  return {
    candidates,
    meta: {
      generatedAt: new Date().toISOString(),
      sources,
      alreadyVerified: merged.length - candidates.length,
    },
  };
}
