import { NextRequest } from "next/server";
import { pinsBackend } from "@/lib/server/backend";
import { failure, isKnownIdShape, json, NOT_FOUND, readJson } from "@/lib/server/http";
import { parsePinUpdate } from "@/lib/server/pin-input";

export const dynamic = "force-dynamic";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsed = parsePinUpdate(await readJson(request));
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  if (!isKnownIdShape(id)) return json(NOT_FOUND, 404);

  try {
    const pin = await pinsBackend().update(id, parsed.value);
    return pin ? json(pin) : json(NOT_FOUND, 404);
  } catch (error: unknown) {
    return failure(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isKnownIdShape(id)) return json(NOT_FOUND, 404);

  try {
    const deleted = await pinsBackend().remove(id);
    return deleted ? json({ deleted: true }) : json(NOT_FOUND, 404);
  } catch (error: unknown) {
    return failure(error);
  }
}
