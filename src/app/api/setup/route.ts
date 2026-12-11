import { NextResponse } from "next/server";
import { ensurePinsTable } from "@/lib/db";
import { hasDatabase } from "@/lib/server/backend";

export const dynamic = "force-dynamic";

/**
 * Setup endpoint — creates the pins table and adds the optional columns.
 * Hit GET /api/setup after connecting your Vercel Postgres database. It is
 * idempotent and additive, so re-running it on an existing table is safe.
 */
export async function GET() {
  if (!hasDatabase()) {
    return NextResponse.json(
      {
        error:
          "POSTGRES_URL is not set. The app is serving sample preview data; connect Postgres for live sightings.",
      },
      { status: 503 }
    );
  }

  try {
    await ensurePinsTable();
    return NextResponse.json({ success: true, message: "pins table ready" });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Setup failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
