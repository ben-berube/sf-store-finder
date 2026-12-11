import { NextResponse } from "next/server";
import { DATA_MODE_HEADER } from "@/lib/types";
import { isUuid } from "@/lib/utils";
import { dataMode, hasDatabase } from "./backend";

/** Reads a JSON body, returning `undefined` for an empty or malformed one. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/** JSON response tagged with whether it came from Postgres or sample data. */
export function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { [DATA_MODE_HEADER]: dataMode(), "Cache-Control": "no-store" },
  });
}

export function failure(error: unknown, fallback = "Database error"): NextResponse {
  const message = error instanceof Error ? error.message : fallback;
  return json({ error: message }, 500);
}

/**
 * Postgres ids are UUIDs. Anything else cannot match a row, so answer 404
 * instead of letting the cast fail with a 500.
 */
export function isKnownIdShape(id: string): boolean {
  return hasDatabase() ? isUuid(id) : id.length > 0 && id.length <= 64;
}

export const NOT_FOUND = { error: "Pin not found" };
