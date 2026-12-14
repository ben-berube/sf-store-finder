import { NextRequest, NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { normalizeHandle } from "@/lib/scouts";
import { badRequest, noDatabaseResponse, serverError, unauthorizedResponse } from "@/lib/server/responses";
import { renameScout, scoutFromRequest } from "@/lib/server/scouts-repo";
import { scoutStats } from "@/lib/server/visits-repo";
import { readJson } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** The scout on this device, with points, visits and miles walked (today, this week, this year). */
export async function GET(request: NextRequest) {
  if (!hasDatabase()) return noDatabaseResponse();
  try {
    const scout = await scoutFromRequest(request);
    if (!scout) return unauthorizedResponse();
    return NextResponse.json({ scout, stats: await scoutStats(scout.id, Date.now()) });
  } catch (error) {
    return serverError(error);
  }
}

/** Renames the scout. Body: `{ handle }`. Handles are unique, ignoring case. */
export async function PATCH(request: NextRequest) {
  const body = (await readJson(request)) as { handle?: unknown } | null;
  const check = normalizeHandle(body?.handle);
  if (!check.ok) return badRequest(check.error);
  if (!hasDatabase()) return noDatabaseResponse();
  try {
    const scout = await scoutFromRequest(request);
    if (!scout) return unauthorizedResponse();
    const result = await renameScout(scout.id, check.handle);
    if (!result.ok) {
      return NextResponse.json({ error: "That handle is taken", code: "HANDLE_TAKEN" }, { status: 409 });
    }
    return NextResponse.json({ scout: result.scout });
  } catch (error) {
    return serverError(error);
  }
}
