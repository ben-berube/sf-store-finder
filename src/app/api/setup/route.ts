import { NextResponse } from "next/server";
import { ensurePinsTable, hasDatabase } from "@/lib/db";
import { noDatabaseResponse } from "@/lib/server/responses";

export const dynamic = "force-dynamic";

/**
 * One-time setup endpoint — creates the pins table and applies the additive
 * columns and check-in history table. Safe to hit repeatedly.
 * Hit GET /api/setup after connecting your Vercel Postgres database.
 */
export async function GET() {
  if (!hasDatabase()) return noDatabaseResponse();
  try {
    await ensurePinsTable();
    return NextResponse.json({ success: true, message: "pins table ready" });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Setup failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
