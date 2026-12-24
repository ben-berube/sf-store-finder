import { NextRequest, NextResponse } from "next/server";
import { BIRD_ID_RATE_LIMIT, checkPhoto, identifyBird } from "@/lib/server/bird-id";
import { clientIp, createRateLimiter } from "@/lib/server/rate-limit";
import { xaiKey } from "@/lib/server/xai";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const allow = createRateLimiter({ limit: BIRD_ID_RATE_LIMIT, windowMs: 60_000 });

export function GET() {
  return NextResponse.json({ enabled: Boolean(xaiKey()) });
}

export async function POST(request: NextRequest) {
  if (!xaiKey()) {
    return NextResponse.json(
      { error: "Bird ID isn't set up on this server yet.", code: "NO_BIRD_KEY" },
      { status: 503 },
    );
  }

  const body: unknown = await request.json().catch(() => null);
  const photo = checkPhoto(body);
  if (!photo.ok) return NextResponse.json({ error: photo.error }, { status: 400 });

  if (!allow(clientIp(request.headers))) {
    return NextResponse.json(
      { error: "That's a lot of birds. Wait a minute and try again." },
      { status: 429 },
    );
  }

  try {
    return NextResponse.json({ result: await identifyBird(photo.photo) });
  } catch (error) {
    console.error("POST /api/bird-id failed:", error);
    return NextResponse.json(
      { error: "Couldn't identify that one right now. Try again in a moment." },
      { status: 502 },
    );
  }
}
