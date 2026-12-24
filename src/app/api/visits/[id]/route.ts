import { NextRequest, NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { badRequest, noDatabaseResponse, serverError, unauthorizedResponse } from "@/lib/server/responses";
import { scoutFromRequest } from "@/lib/server/scouts-repo";
import { setVisitFlavors } from "@/lib/server/visits-repo";
import { isUuid, readJson } from "@/lib/validation";
import { parseBoughtFlavors } from "@/lib/visits";

export const dynamic = "force-dynamic";

/**
 * Logs what the scout bought on a visit. Body: `{ flavors: ["Cool Mint", …] }`.
 * This is the scout's own record; it never changes the store's sighting.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await readJson(request)) as { flavors?: unknown } | null;
  const flavors = parseBoughtFlavors(body?.flavors);
  if (!flavors.ok) return badRequest(flavors.error);
  if (!hasDatabase()) return noDatabaseResponse();
  const notFound = NextResponse.json({ error: "Visit not found" }, { status: 404 });
  if (!isUuid(id)) return notFound;
  try {
    const scout = await scoutFromRequest(request);
    if (!scout) return unauthorizedResponse();
    const visit = await setVisitFlavors(scout.id, id, flavors.value);
    return visit ? NextResponse.json({ visit }) : notFound;
  } catch (error) {
    return serverError(error);
  }
}
