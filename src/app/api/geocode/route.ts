import { NextRequest, NextResponse } from "next/server";
import { SF_BBOX } from "@/lib/geo";
import { findNeighborhood } from "@/lib/neighborhoods";
import { OVERPASS_USER_AGENT } from "@/lib/server/overpass-query.mjs";
import type { GeocodeResult } from "@/lib/types";

export const dynamic = "force-dynamic";

interface NominatimItem {
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
}

// Address lookup for when no Google Maps key is set. Nominatim's usage policy
// allows at most one request per second and forbids autocomplete, so this is
// only called on an explicit search, is cached, and is spaced out server-side.

const ENDPOINT = "https://nominatim.openstreetmap.org/search";
const MIN_INTERVAL_MS = 1100;
const CACHE_LIMIT = 300;

const shared = globalThis as typeof globalThis & {
  __zapGeocode?: { cache: Map<string, GeocodeResult[]>; queue: Promise<void>; last: number };
};
const state = (shared.__zapGeocode ??= { cache: new Map(), queue: Promise.resolve(), last: 0 });

function shortLabel(item: NominatimItem): string {
  const parts = item.display_name.split(", ");
  const cut = parts.findIndex((p) => p === "San Francisco");
  return (cut > 0 ? parts.slice(0, cut) : parts.slice(0, 3)).join(", ");
}

async function lookup(query: string): Promise<GeocodeResult[]> {
  const [west, south, east, north] = SF_BBOX;
  const url = new URL(ENDPOINT);
  url.search = new URLSearchParams({
    q: `${query}, San Francisco, CA`,
    format: "jsonv2",
    limit: "5",
    countrycodes: "us",
    viewbox: `${west},${north},${east},${south}`,
    bounded: "1",
  }).toString();

  const res = await fetch(url, {
    headers: { "User-Agent": OVERPASS_USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(7_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const items = (await res.json()) as NominatimItem[];
  const results: GeocodeResult[] = [];
  for (const item of items) {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    const neighborhood = findNeighborhood(lat, lng);
    if (!neighborhood) continue;
    results.push({ label: shortLabel(item), lat, lng, neighborhood: neighborhood.short });
  }
  return results;
}

/** Runs lookups one at a time, at least MIN_INTERVAL_MS apart. */
function throttled(query: string): Promise<GeocodeResult[]> {
  const run = state.queue.then(async () => {
    const wait = state.last + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    state.last = Date.now();
    return lookup(query);
  });
  state.queue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim().slice(0, 120) ?? "";
  if (query.length < 3) {
    return NextResponse.json({ error: "q must be at least 3 characters" }, { status: 400 });
  }

  const key = query.toLowerCase();
  const cached = state.cache.get(key);
  if (cached) return NextResponse.json({ results: cached });

  try {
    const results = await throttled(query);
    if (state.cache.size >= CACHE_LIMIT) {
      const oldest = state.cache.keys().next().value;
      if (oldest !== undefined) state.cache.delete(oldest);
    }
    state.cache.set(key, results);
    return NextResponse.json({ results });
  } catch {
    return NextResponse.json(
      { error: "Address lookup is unavailable right now. Place the pin on the map instead." },
      { status: 502 }
    );
  }
}
