import { NextRequest, NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { noDatabaseResponse, serverError } from "@/lib/server/responses";
import { createScout } from "@/lib/server/scouts-repo";

export const dynamic = "force-dynamic";

const WINDOW_MS = 60 * 60 * 1000;
const PER_WINDOW = 20;
const recent = new Map<string, number[]>();

function rateLimited(ip: string, now: number): boolean {
  const times = (recent.get(ip) ?? []).filter((time) => now - time < WINDOW_MS);
  if (times.length >= PER_WINDOW) {
    recent.set(ip, times);
    return true;
  }
  times.push(now);
  recent.set(ip, times);
  if (recent.size > 5000) recent.clear();
  return false;
}

/**
 * Issues a scout account: no email, no password. The response carries the
 * device key once; the server stores only its hash.
 */
export async function POST(request: NextRequest) {
  if (!hasDatabase()) return noDatabaseResponse();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (rateLimited(ip, Date.now())) {
    return NextResponse.json({ error: "Too many new accounts from here. Try again later." }, { status: 429 });
  }
  try {
    const { token, scout } = await createScout();
    return NextResponse.json({ token, scout }, { status: 201 });
  } catch (error) {
    return serverError(error);
  }
}
