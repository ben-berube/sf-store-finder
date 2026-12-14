import { NextRequest, NextResponse } from "next/server";
import { errorMessage, hasDatabase } from "@/lib/db";
import { deletePin, updatePin } from "@/lib/server/pins-repo";
import { noDatabaseResponse, notFoundResponse } from "@/lib/server/responses";
import { optionalScout } from "@/lib/server/scouts-repo";
import { isUuid, parsePinInput, readJson } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsed = parsePinInput(await readJson(request));

  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  if (!hasDatabase()) return noDatabaseResponse();
  if (!isUuid(id)) return notFoundResponse();

  try {
    const scout = await optionalScout(request);
    const pin = await updatePin(id, parsed.value, scout?.id ?? null);
    return pin ? NextResponse.json(pin) : notFoundResponse();
  } catch (error: unknown) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  if (!hasDatabase()) return noDatabaseResponse();
  if (!isUuid(id)) return notFoundResponse();

  try {
    const deleted = await deletePin(id);
    return deleted ? NextResponse.json({ deleted: true }) : notFoundResponse();
  } catch (error: unknown) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
