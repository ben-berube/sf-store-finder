import { NextRequest, NextResponse } from "next/server";
import { excludeVerified, type CandidatesResponse } from "@/lib/candidates";
import { hasDatabase } from "@/lib/db";
import { DEFAULT_WAIT_MS, discoverCandidates } from "@/lib/server/candidates-service";
import { listPins } from "@/lib/server/pins-repo";
import type { Pin } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Long enough for every Overpass mirror to be tried once. */
const FRESH_WAIT_MS = 28_000;

/**
 * Scout-radar leads: real San Francisco stores that might be worth checking
 * and have no verified sighting yet. Sourced from OpenStreetMap (and Google
 * Places when configured); nothing about stock, flavors or prices is implied.
 *
 * `?fresh=1` waits for a live answer instead of falling back to the seed
 * quickly, and responds 503 if no live data could be fetched.
 */
export async function GET(request: NextRequest) {
  const wantFresh = request.nextUrl.searchParams.get("fresh") === "1";
  const discovery = await discoverCandidates(wantFresh ? FRESH_WAIT_MS : DEFAULT_WAIT_MS);

  if (wantFresh && discovery.meta.status !== "live" && discovery.meta.status !== "cached") {
    return NextResponse.json(
      { error: "Live OpenStreetMap data is unavailable right now", meta: discovery.meta },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  let verified: Pin[] = [];
  if (hasDatabase()) {
    try {
      verified = await listPins();
    } catch {
      // No pins table yet: nothing is verified, so nothing to exclude.
    }
  }

  const candidates = excludeVerified(discovery.candidates, verified);
  const body: CandidatesResponse = {
    candidates,
    meta: {
      ...discovery.meta,
      total: discovery.candidates.length,
      alreadyVerified: discovery.candidates.length - candidates.length,
    },
  };

  const settled = !body.meta.refreshing && (body.meta.status === "live" || body.meta.status === "cached");
  return NextResponse.json(body, {
    headers: {
      "Cache-Control": settled
        ? "public, s-maxage=300, stale-while-revalidate=3600"
        : "no-store",
    },
  });
}
