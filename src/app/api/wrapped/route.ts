import { NextRequest, NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { neighborhoodAt } from "@/lib/neighborhoods";
import { badRequest, noDatabaseResponse, serverError, unauthorizedResponse } from "@/lib/server/responses";
import { scoutFromRequest } from "@/lib/server/scouts-repo";
import { visitsBetween } from "@/lib/server/visits-repo";
import { cachedStories, storiesConfigured } from "@/lib/server/wrapped-stories";
import { buildWrapped, parseWrappedYear, sfYearRange, wrappedWindow } from "@/lib/wrapped";

export const dynamic = "force-dynamic";

/**
 * A scout's Zyn Wrapped for a year: months, constellations and any stories
 * already written. Missing stories come from POST /api/wrapped/stories.
 */
export async function GET(request: NextRequest) {
  const now = Date.now();
  const year = parseWrappedYear(request.nextUrl.searchParams.get("year"), now);
  if (year === null) return badRequest("year must be a past or current year");
  if (!hasDatabase()) return noDatabaseResponse();
  try {
    const scout = await scoutFromRequest(request);
    if (!scout) return unauthorizedResponse();
    const range = sfYearRange(year);
    const [visits, stories] = await Promise.all([
      visitsBetween(scout.id, range.from, range.to),
      cachedStories(scout.id, year),
    ]);
    const data = buildWrapped(year, visits, neighborhoodAt, stories);
    return NextResponse.json({
      wrapped: data,
      scout,
      window: wrappedWindow(now),
      grok: storiesConfigured(),
    });
  } catch (error) {
    return serverError(error);
  }
}
