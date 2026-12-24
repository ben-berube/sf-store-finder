import { NextResponse } from "next/server";
import { clientIp, createRateLimiter } from "@/lib/server/rate-limit";
import { XAI_DEFAULT_MODEL, xaiKey, xaiStructured } from "@/lib/server/xai";
import { readJson } from "@/lib/validation";
import {
  TRANSCRIPT_MAX,
  VOICE_SCHEMA,
  VOICE_SYSTEM_PROMPT,
  parseTranscript,
  verifyExtraction,
  voiceUserPrompt,
} from "@/lib/voice-parse";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

const allow = createRateLimiter({ limit: 20, windowMs: 60_000 });

function voiceModel(): string {
  return process.env.XAI_VOICE_MODEL?.trim() || XAI_DEFAULT_MODEL;
}

/** Lets the client hide the voice option when this deployment has no xAI key. */
export function GET() {
  return NextResponse.json({ enabled: xaiKey() !== null });
}

export async function POST(request: Request) {
  const body = (await readJson(request)) as { transcript?: unknown } | null;
  const transcript = parseTranscript(body?.transcript);
  if (!transcript) {
    return NextResponse.json(
      { error: `transcript must be 1 to ${TRANSCRIPT_MAX} characters` },
      { status: 400 }
    );
  }

  if (!xaiKey()) {
    return NextResponse.json(
      { error: "Voice notes aren't set up on this deployment. Fill in the form instead.", code: "NO_VOICE_KEY" },
      { status: 503 }
    );
  }

  if (!allow(clientIp(request.headers))) {
    return NextResponse.json(
      { error: "Too many voice notes in a minute. Wait a moment or fill in the form." },
      { status: 429 }
    );
  }

  try {
    const raw = await xaiStructured({
      model: voiceModel(),
      system: VOICE_SYSTEM_PROMPT,
      content: [{ type: "input_text", text: voiceUserPrompt(transcript) }],
      schemaName: "pin_note",
      schema: VOICE_SCHEMA,
      reasoningEffort: "low",
      timeoutMs: 15_000,
    });
    return NextResponse.json({ transcript, extraction: verifyExtraction(raw, transcript) });
  } catch (error) {
    console.error("POST /api/voice-parse failed:", error);
    return NextResponse.json(
      { error: "Couldn't read that note right now. Fill in the form below." },
      { status: 502 }
    );
  }
}
