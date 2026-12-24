import { NextRequest, NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { clientIp, createRateLimiter } from "@/lib/server/rate-limit";
import { noDatabaseResponse, serverError } from "@/lib/server/responses";
import { createScout } from "@/lib/server/scouts-repo";

export const dynamic = "force-dynamic";

const allowNewScout = createRateLimiter({ limit: 20, windowMs: 60 * 60 * 1000 });

/**
 * Issues a scout account: no email, no password. The response carries the
 * device key once; the server stores only its hash.
 */
export async function POST(request: NextRequest) {
  if (!hasDatabase()) return noDatabaseResponse();
  if (!allowNewScout(clientIp(request.headers))) {
    return NextResponse.json({ error: "Too many new accounts from here. Try again later." }, { status: 429 });
  }
  try {
    const { token, scout } = await createScout();
    return NextResponse.json({ token, scout }, { status: 201 });
  } catch (error) {
    return serverError(error);
  }
}
