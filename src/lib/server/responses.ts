import { NextResponse } from "next/server";

/**
 * Writes need a database. In preview mode the client keeps new sightings in
 * the browser instead, so the API refuses rather than pretending to save.
 */
export function noDatabaseResponse() {
  return NextResponse.json(
    {
      error: "No database connected. Set POSTGRES_URL to save sightings.",
      code: "NO_DATABASE",
    },
    { status: 503 }
  );
}

export function notFoundResponse() {
  return NextResponse.json({ error: "Pin not found" }, { status: 404 });
}

export function unauthorizedResponse() {
  return NextResponse.json(
    {
      error: "No scout account on this device yet. Create one with POST /api/scouts.",
      code: "NO_SCOUT",
    },
    { status: 401 }
  );
}

export function badRequest(error: string, code?: string) {
  return NextResponse.json(code ? { error, code } : { error }, { status: 400 });
}

export function serverError(error: unknown) {
  return NextResponse.json(
    { error: error instanceof Error ? error.message : "Database error" },
    { status: 500 }
  );
}
