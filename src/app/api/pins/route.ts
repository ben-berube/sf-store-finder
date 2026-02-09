import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import type { NewPin } from "@/lib/types";

export async function GET() {
  try {
    const { rows } = await sql`
      SELECT * FROM pins ORDER BY created_at DESC
    `;
    return NextResponse.json(rows);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Database error";
    // Table might not exist yet
    if (message.includes("does not exist")) {
      return NextResponse.json([]);
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const body: NewPin = await request.json();

  if (
    !body.name ||
    typeof body.lat !== "number" ||
    typeof body.lng !== "number"
  ) {
    return NextResponse.json(
      { error: "name, lat, and lng are required" },
      { status: 400 }
    );
  }

  try {
    const { rows } = await sql`
      INSERT INTO pins (name, address, lat, lng, price, availability, flavors, notes)
      VALUES (
        ${body.name},
        ${body.address || null},
        ${body.lat},
        ${body.lng},
        ${body.price || null},
        ${body.availability || null},
        ${body.flavors || null},
        ${body.notes || null}
      )
      RETURNING *
    `;
    return NextResponse.json(rows[0], { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Database error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
