import { unstable_cache } from "next/cache";
import { after } from "next/server";
import seed from "@/data/osm-seed.json";
import {
  mergeCandidates,
  type Candidate,
  type CandidatesMeta,
  type CandidatesStatus,
  type SourceReport,
} from "@/lib/candidates";
import { fetchGoogleCandidates, googlePlacesKey } from "./google-places";
import { fetchOverpassCandidates } from "./overpass";

const OSM_TTL_SECONDS = 6 * 60 * 60;
const GOOGLE_TTL_SECONDS = 24 * 60 * 60;

/** How long a request waits for a cold live fetch before answering with the bundled seed. */
export const DEFAULT_WAIT_MS = 3_500;
/** After a failed fetch, serve fallbacks for a while instead of hammering the upstream. */
const RETRY_AFTER_FAILURE_MS = 60_000;
const LIVE_WINDOW_MS = 60_000;

interface Snapshot {
  candidates: Candidate[];
  fetchedAt: string;
  detail?: string;
}

type SourceState =
  | { kind: "ready"; snapshot: Snapshot }
  | { kind: "stale"; snapshot: Snapshot; refreshing: boolean; error?: string }
  | { kind: "pending" }
  | { kind: "failed"; error: string };

/** Lets an in-flight refresh finish after the response has been sent. */
function keepAlive(work: Promise<unknown>) {
  const settled = work.catch(() => undefined);
  try {
    after(() => settled);
  } catch {
    // Outside a request scope there is nothing to extend.
  }
}

/**
 * In-process layer over a cached loader: de-duplicates concurrent refreshes,
 * serves the last good snapshot while a refresh runs, and backs off after a
 * failure. Cross-instance persistence comes from `unstable_cache`.
 */
class CachedSource {
  private inflight: Promise<Snapshot> | null = null;
  private lastGood: Snapshot | null = null;
  private lastFailure: { at: number; message: string } | null = null;
  private readonly load: () => Promise<Snapshot>;
  private readonly ttlMs: number;

  constructor(load: () => Promise<Snapshot>, ttlMs: number) {
    this.load = load;
    this.ttlMs = ttlMs;
  }

  private refresh(): Promise<Snapshot> {
    if (!this.inflight) {
      this.inflight = this.load()
        .then((snapshot) => {
          this.lastGood = snapshot;
          this.lastFailure = null;
          return snapshot;
        })
        .catch((error: unknown) => {
          this.lastFailure = {
            at: Date.now(),
            message: error instanceof Error ? error.message : "fetch failed",
          };
          throw error;
        })
        .finally(() => {
          this.inflight = null;
        });
    }
    return this.inflight;
  }

  async get(waitMs: number): Promise<SourceState> {
    const { lastGood, lastFailure } = this;
    if (lastGood && Date.now() - Date.parse(lastGood.fetchedAt) < this.ttlMs) {
      return { kind: "ready", snapshot: lastGood };
    }
    if (lastFailure && Date.now() - lastFailure.at < RETRY_AFTER_FAILURE_MS) {
      return lastGood
        ? { kind: "stale", snapshot: lastGood, refreshing: false, error: lastFailure.message }
        : { kind: "failed", error: lastFailure.message };
    }

    const refresh = this.refresh();
    if (lastGood) {
      keepAlive(refresh);
      return { kind: "stale", snapshot: lastGood, refreshing: true };
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), waitMs);
    });
    try {
      const outcome = await Promise.race([refresh, timeout]);
      if (outcome === "timeout") {
        keepAlive(refresh);
        return { kind: "pending" };
      }
      return { kind: "ready", snapshot: outcome };
    } catch (error) {
      return { kind: "failed", error: error instanceof Error ? error.message : "fetch failed" };
    } finally {
      clearTimeout(timer);
    }
  }
}

const osmSource = new CachedSource(
  unstable_cache(
    async (): Promise<Snapshot> => {
      const { candidates, endpoint } = await fetchOverpassCandidates();
      return { candidates, fetchedAt: new Date().toISOString(), detail: `via ${endpoint}` };
    },
    ["candidates-osm-v1"],
    { revalidate: OSM_TTL_SECONDS }
  ),
  OSM_TTL_SECONDS * 1000
);

const googleSource = new CachedSource(
  unstable_cache(
    async (): Promise<Snapshot> => {
      const key = googlePlacesKey();
      if (!key) throw new Error("Google Places discovery is disabled");
      const candidates = await fetchGoogleCandidates(key);
      return { candidates, fetchedAt: new Date().toISOString() };
    },
    ["candidates-google-v1"],
    { revalidate: GOOGLE_TTL_SECONDS }
  ),
  GOOGLE_TTL_SECONDS * 1000
);

const SEED_CANDIDATES = seed.candidates as Candidate[];
const SEED_COVERAGE = seed.coverage === "full" ? "full" : "partial";
const OSM_ATTRIBUTION = "© OpenStreetMap contributors (ODbL)";

function isLive(snapshot: Snapshot): boolean {
  return Date.now() - Date.parse(snapshot.fetchedAt) < LIVE_WINDOW_MS;
}

interface OsmOutcome {
  candidates: Candidate[];
  status: CandidatesStatus;
  refreshing: boolean;
  report: SourceReport;
}

function resolveOsm(state: SourceState): OsmOutcome {
  const seedOutcome = (refreshing: boolean, detail: string): OsmOutcome => ({
    candidates: SEED_CANDIDATES,
    status: SEED_CANDIDATES.length > 0 ? "seed" : "unavailable",
    refreshing,
    report: {
      source: "osm",
      status: SEED_CANDIDATES.length > 0 ? "seed" : "error",
      count: SEED_CANDIDATES.length,
      fetchedAt: SEED_CANDIDATES.length > 0 ? seed.generatedAt : null,
      coverage: SEED_COVERAGE,
      detail,
    },
  });

  switch (state.kind) {
    case "ready":
      return {
        candidates: state.snapshot.candidates,
        status: isLive(state.snapshot) ? "live" : "cached",
        refreshing: false,
        report: {
          source: "osm",
          status: "ok",
          count: state.snapshot.candidates.length,
          fetchedAt: state.snapshot.fetchedAt,
          detail: state.snapshot.detail,
        },
      };
    case "stale":
      return {
        candidates: state.snapshot.candidates,
        status: "stale",
        refreshing: state.refreshing,
        report: {
          source: "osm",
          status: "stale",
          count: state.snapshot.candidates.length,
          fetchedAt: state.snapshot.fetchedAt,
          detail: state.error ?? "Refreshing in the background",
        },
      };
    case "pending":
      return seedOutcome(
        true,
        `Live OpenStreetMap query still running; showing the bundled ${SEED_COVERAGE} snapshot`
      );
    case "failed":
      return seedOutcome(false, `${state.error}; showing the bundled ${SEED_COVERAGE} snapshot`);
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
}

function resolveGoogle(state: SourceState | null): { candidates: Candidate[]; report: SourceReport } {
  if (!state) {
    return {
      candidates: [],
      report: { source: "google", status: "disabled", count: 0, fetchedAt: null },
    };
  }
  switch (state.kind) {
    case "ready":
    case "stale":
      return {
        candidates: state.snapshot.candidates,
        report: {
          source: "google",
          status: state.kind === "ready" ? "ok" : "stale",
          count: state.snapshot.candidates.length,
          fetchedAt: state.snapshot.fetchedAt,
        },
      };
    case "pending":
      return {
        candidates: [],
        report: {
          source: "google",
          status: "error",
          count: 0,
          fetchedAt: null,
          detail: "Still loading",
        },
      };
    case "failed":
      return {
        candidates: [],
        report: {
          source: "google",
          status: "error",
          count: 0,
          fetchedAt: null,
          detail: state.error,
        },
      };
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
}

export interface Discovery {
  candidates: Candidate[];
  meta: Omit<CandidatesMeta, "total" | "alreadyVerified">;
}

/**
 * Collects unverified leads from OpenStreetMap (always) and Google Places
 * (when configured). Never throws: when live data cannot be had in time it
 * answers with the last good snapshot or the bundled seed, and says so.
 */
export async function discoverCandidates(waitMs: number = DEFAULT_WAIT_MS): Promise<Discovery> {
  const useGoogle = googlePlacesKey() !== null;
  const [osmState, googleState] = await Promise.all([
    osmSource.get(waitMs),
    useGoogle ? googleSource.get(waitMs) : Promise.resolve(null),
  ]);
  const osm = resolveOsm(osmState);
  const google = resolveGoogle(googleState);

  const attribution = [OSM_ATTRIBUTION];
  if (google.candidates.length > 0) attribution.push("Google Maps");

  return {
    candidates: mergeCandidates(osm.candidates, google.candidates),
    meta: {
      status: osm.status,
      refreshing: osm.refreshing || googleState?.kind === "pending",
      fetchedAt: osm.report.fetchedAt,
      sources: [osm.report, google.report],
      attribution,
    },
  };
}
