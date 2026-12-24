import { NextRequest, NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { groupDetail } from "@/lib/server/groups-repo";
import { noDatabaseResponse, serverError } from "@/lib/server/responses";
import { optionalScout } from "@/lib/server/scouts-repo";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** A group's totals, rank among all groups, and member leaderboard. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!hasDatabase()) return noDatabaseResponse();
  const notFound = NextResponse.json({ error: "Group not found" }, { status: 404 });
  if (!isUuid(id)) return notFound;
  try {
    const scout = await optionalScout(request);
    const group = await groupDetail(id, scout?.id ?? null);
    return group ? NextResponse.json({ group }) : notFound;
  } catch (error) {
    return serverError(error);
  }
}
