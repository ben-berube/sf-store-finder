import { NextRequest, NextResponse } from "next/server";
import { errorMessage, hasDatabase } from "@/lib/db";
import { buildSamplePins } from "@/lib/sample-pins";
import { insertPin, listPins } from "@/lib/server/pins-repo";
import { noDatabaseResponse } from "@/lib/server/responses";
import { optionalScout } from "@/lib/server/scouts-repo";
import { PINS_SOURCE_HEADER, type NewPin, type PinsSource } from "@/lib/types";
import { parsePinInput, readJson } from "@/lib/validation";

export const dynamic = "force-dynamic";

function pinsResponse(pins: unknown[], source: PinsSource) {
  return NextResponse.json(pins, { headers: { [PINS_SOURCE_HEADER]: source } });
}

/**
 * Lists verified sightings, newest first. Without a database it returns the
 * bundled sample set, flagged per row (`sample: true`) and in the
 * `x-pins-source: sample` header so clients can badge it as preview data.
 */
export async function GET() {
  if (!hasDatabase()) {
    return pinsResponse(buildSamplePins(Date.now()), "sample");
  }
  try {
    return pinsResponse(await listPins(), "postgres");
  } catch (error: unknown) {
    const message = errorMessage(error);
    // Table might not exist yet
    if (message.includes("does not exist")) {
      return pinsResponse([], "postgres");
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const parsed = parsePinInput(await readJson(request));
  if (!parsed.ok || parsed.value.lat === undefined || parsed.value.lng === undefined) {
    const error =
      parsed.ok || parsed.error === "name is required" || parsed.error === "Invalid JSON body"
        ? "name, lat, and lng are required"
        : parsed.error;
    return NextResponse.json({ error }, { status: 400 });
  }
  if (!hasDatabase()) return noDatabaseResponse();

  try {
    const scout = await optionalScout(request);
    const pin = await insertPin(parsed.value as NewPin, scout?.id ?? null);
    return NextResponse.json(pin, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
