import { NextRequest, NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { leaveGroup } from "@/lib/server/groups-repo";
import { noDatabaseResponse, serverError, unauthorizedResponse } from "@/lib/server/responses";
import { scoutFromRequest } from "@/lib/server/scouts-repo";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Leaves a group. Points already earned stay with the scout. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!hasDatabase()) return noDatabaseResponse();
  const notMember = NextResponse.json({ error: "Not a member of that group" }, { status: 404 });
  if (!isUuid(id)) return notMember;
  try {
    const scout = await scoutFromRequest(request);
    if (!scout) return unauthorizedResponse();
    return (await leaveGroup(scout.id, id)) ? NextResponse.json({ left: true }) : notMember;
  } catch (error) {
    return serverError(error);
  }
}
