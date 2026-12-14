import { NextRequest, NextResponse } from "next/server";
import { errorMessage, hasDatabase } from "@/lib/db";
import { buildSampleCheckins, isSampleId } from "@/lib/sample-pins";
import { addCheckin, listCheckins } from "@/lib/server/pins-repo";
import { noDatabaseResponse, notFoundResponse } from "@/lib/server/responses";
import { optionalScout } from "@/lib/server/scouts-repo";
import { isAvailability, isUuid, readJson } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Stock history for one sighting, newest first. */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  if (!hasDatabase()) {
    return NextResponse.json(isSampleId(id) ? buildSampleCheckins(id, Date.now()) : []);
  }
  if (!isUuid(id)) return notFoundResponse();

  try {
    return NextResponse.json(await listCheckins(id));
  } catch (error: unknown) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}

/**
 * One-tap community check-in. Body: `{ availability, carries? }`.
 * `carries: false` records "confirmed: this store doesn't sell it".
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = (await readJson(request)) as { availability?: unknown; carries?: unknown } | null;

  if (!body || !isAvailability(body.availability)) {
    return NextResponse.json(
      { error: "availability must be one of in_stock, limited, out_of_stock" },
      { status: 400 }
    );
  }
  if (!hasDatabase()) return noDatabaseResponse();
  if (!isUuid(id)) return notFoundResponse();

  // Seeing it on the shelf proves the store carries it; "out" alone says nothing either way.
  const carries =
    body.availability === "out_of_stock"
      ? typeof body.carries === "boolean"
        ? body.carries
        : null
      : true;

  try {
    const scout = await optionalScout(request);
    const result = await addCheckin(id, body.availability, carries, scout?.id ?? null);
    return result ? NextResponse.json(result, { status: 201 }) : notFoundResponse();
  } catch (error: unknown) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
