import { NextRequest } from "next/server";
import { pinsBackend } from "@/lib/server/backend";
import { failure, json, readJson } from "@/lib/server/http";
import { parseNewPin } from "@/lib/server/pin-input";

export const dynamic = "force-dynamic";

/**
 * Verified sightings, newest first.
 *
 * Without POSTGRES_URL this returns sample preview rows instead, each flagged
 * `sample: true`, and the `x-zap-data-mode` response header reads "sample".
 */
export async function GET() {
  try {
    return json(await pinsBackend().list());
  } catch (error: unknown) {
    return failure(error);
  }
}

export async function POST(request: NextRequest) {
  const parsed = parseNewPin(await readJson(request));
  if (!parsed.ok) return json({ error: parsed.error }, 400);

  try {
    return json(await pinsBackend().insert(parsed.value), 201);
  } catch (error: unknown) {
    return failure(error);
  }
}
