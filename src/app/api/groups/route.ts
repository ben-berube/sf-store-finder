import { NextRequest, NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { MAX_GROUPS_PER_SCOUT, normalizeGroupName } from "@/lib/groups";
import { createGroup, listGroups } from "@/lib/server/groups-repo";
import { badRequest, noDatabaseResponse, serverError, unauthorizedResponse } from "@/lib/server/responses";
import { optionalScout, scoutFromRequest } from "@/lib/server/scouts-repo";
import { readJson } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Every Zyn group, ranked by points. `?q=` filters by name or join code. */
export async function GET(request: NextRequest) {
  if (!hasDatabase()) return noDatabaseResponse();
  const query = request.nextUrl.searchParams.get("q")?.trim().slice(0, 40) || undefined;
  try {
    const scout = await optionalScout(request);
    return NextResponse.json({ groups: await listGroups({ scoutId: scout?.id ?? null, query }) });
  } catch (error) {
    return serverError(error);
  }
}

/** Creates a group; its creator is the first member. Body: `{ name }`. */
export async function POST(request: NextRequest) {
  const body = (await readJson(request)) as { name?: unknown } | null;
  const check = normalizeGroupName(body?.name);
  if (!check.ok) return badRequest(check.error);
  if (!hasDatabase()) return noDatabaseResponse();
  try {
    const scout = await scoutFromRequest(request);
    if (!scout) return unauthorizedResponse();
    const result = await createGroup(scout.id, check.name);
    if (result.ok) return NextResponse.json({ group: result.group }, { status: 201 });
    return result.reason === "name_taken"
      ? NextResponse.json({ error: "A group with that name exists. Join it instead?", code: "NAME_TAKEN" }, { status: 409 })
      : NextResponse.json(
          { error: `You can be in up to ${MAX_GROUPS_PER_SCOUT} groups`, code: "TOO_MANY_GROUPS" },
          { status: 409 }
        );
  } catch (error) {
    return serverError(error);
  }
}
