import { NextRequest, NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { neighborhoodAt } from "@/lib/neighborhoods";
import { badRequest, noDatabaseResponse, serverError, unauthorizedResponse } from "@/lib/server/responses";
import { scoutFromRequest } from "@/lib/server/scouts-repo";
import { visitsBetween } from "@/lib/server/visits-repo";
import { ensureStories } from "@/lib/server/wrapped-stories";
import { readJson } from "@/lib/validation";
import { MADE_UP_LABEL, buildWrapped, parseWrappedYear, sfYearRange, storyPrompts } from "@/lib/wrapped";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Writes the made-up visit stories for a scout's Wrapped (one per active
 * month) with Grok, or templates without a key, and caches them. Body: `{ year? }`.
 */
export async function POST(request: NextRequest) {
  const body = (await readJson(request)) as { year?: unknown } | null;
  const year = parseWrappedYear(body?.year, Date.now());
  if (year === null) return badRequest("year must be a past or current year");
  if (!hasDatabase()) return noDatabaseResponse();
  try {
    const scout = await scoutFromRequest(request);
    if (!scout) return unauthorizedResponse();
    const range = sfYearRange(year);
    const data = buildWrapped(year, await visitsBetween(scout.id, range.from, range.to), neighborhoodAt);
    const stories = await ensureStories(scout.id, year, storyPrompts(data));
    return NextResponse.json({ stories, label: MADE_UP_LABEL });
  } catch (error) {
    return serverError(error);
  }
}
