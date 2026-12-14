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
