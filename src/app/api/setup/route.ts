import { NextResponse } from "next/server";
import { ensurePinsTable } from "@/lib/db";

/**
 * One-time setup endpoint — creates the pins table.
 * Hit GET /api/setup after connecting your Vercel Postgres database.
 */
export async function GET() {
  try {
    await ensurePinsTable();
    return NextResponse.json({ success: true, message: "pins table ready" });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Setup failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
