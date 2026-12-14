import { NextRequest, NextResponse } from "next/server";
import { GEOCODE_MIN_QUERY, geocode, parseGeocodeQuery } from "@/lib/server/geocode";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const query = parseGeocodeQuery(request.nextUrl.searchParams.get("q"));
  if (!query) {
    return NextResponse.json(
      { error: `q must be at least ${GEOCODE_MIN_QUERY} characters` },
      { status: 400 }
    );
  }

  try {
    return NextResponse.json({ results: await geocode(query) });
  } catch (error) {
    console.error("GET /api/geocode failed:", error);
    return NextResponse.json(
      { error: "Address lookup is unavailable right now. Place the pin on the map instead." },
      { status: 502 }
    );
  }
}
