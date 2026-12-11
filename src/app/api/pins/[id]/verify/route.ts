import { NextRequest } from "next/server";
import { pinsBackend } from "@/lib/server/backend";
import { failure, isKnownIdShape, json, NOT_FOUND, readJson } from "@/lib/server/http";
import { parseVerify } from "@/lib/server/pin-input";

export const dynamic = "force-dynamic";

/**
 * One-tap community verification.
 *
 * An empty body confirms the sighting as it stands ("still in stock") and
 * adds a confirmation. A body with `availability` and/or `carries` records a
 * changed status and restarts the count. Either way the freshness timestamp
 * moves to now.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const parsed = parseVerify(await readJson(request));
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  if (!isKnownIdShape(id)) return json(NOT_FOUND, 404);

  try {
    const pin = await pinsBackend().verify(id, parsed.value);
    return pin ? json(pin) : json(NOT_FOUND, 404);
  } catch (error: unknown) {
    return failure(error);
  }
}
