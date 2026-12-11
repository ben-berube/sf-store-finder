import { NextResponse } from "next/server";
import { pinsBackend } from "@/lib/server/backend";
import { getCandidates } from "@/lib/server/candidates-service";
import type { Pin } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Unverified leads for the scout layer: real San Francisco convenience
 * stores, smoke shops, liquor stores and gas stations from OpenStreetMap
 * (plus Google Places when a server key is configured), minus any store a
 * verified sighting already covers.
 *
 * Leads carry only what the source states — name, category, address,
 * coordinates, attribution. Nothing here says a store stocks anything.
 *
 * Always answers 200. If every source is down the list is empty and
 * `meta.sources[].status` reads "unavailable".
 */
export async function GET() {
  let pins: Pin[] = [];
  try {
    pins = await pinsBackend().list();
  } catch {
    // Leads are still useful without the verified set; the client de-dupes too.
  }

  const body = await getCandidates(pins);
  const usable = body.meta.sources.some((s) => s.status !== "unavailable");

  return NextResponse.json(body, {
    headers: {
      "Cache-Control": usable
        ? "public, s-maxage=900, stale-while-revalidate=86400"
        : "no-store",
    },
  });
}
