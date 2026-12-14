import { NextRequest, NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { MAX_GROUPS_PER_SCOUT, normalizeGroupCode } from "@/lib/groups";
import { groupDetail, joinGroup } from "@/lib/server/groups-repo";
import { badRequest, noDatabaseResponse, serverError, unauthorizedResponse } from "@/lib/server/responses";
import { scoutFromRequest } from "@/lib/server/scouts-repo";
import { isUuid, readJson } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Joins a group by its id or its 6-character code. Body: `{ id }` or `{ code }`. */
export async function POST(request: NextRequest) {
  const body = (await readJson(request)) as { id?: unknown; code?: unknown } | null;
  const id = typeof body?.id === "string" && isUuid(body.id) ? body.id : null;
  const code = id ? null : normalizeGroupCode(body?.code);
  if (!id && !code) return badRequest("Send a group id or a 6-character join code");
  if (!hasDatabase()) return noDatabaseResponse();
  try {
    const scout = await scoutFromRequest(request);
    if (!scout) return unauthorizedResponse();
    const result = await joinGroup(scout.id, id ? { id } : { code: code! });
    if (!result.ok) {
      return result.reason === "not_found"
        ? NextResponse.json({ error: "No group with that code", code: "GROUP_NOT_FOUND" }, { status: 404 })
        : NextResponse.json(
            { error: `You can be in up to ${MAX_GROUPS_PER_SCOUT} groups`, code: "TOO_MANY_GROUPS" },
            { status: 409 }
          );
    }
    const group = await groupDetail(result.groupId, scout.id);
    return NextResponse.json(
      { group, already_member: result.alreadyMember },
      { status: result.alreadyMember ? 200 : 201 }
    );
  } catch (error) {
    return serverError(error);
  }
}
