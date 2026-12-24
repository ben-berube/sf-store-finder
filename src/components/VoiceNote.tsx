"use client";

import { Keyboard, LoaderCircle, MapPin, Mic, RotateCcw, Square, Undo2 } from "lucide-react";
import { useState } from "react";
import { useSpeechRecognition } from "@/hooks/useSpeechRecognition";
import { categoryLabel } from "@/lib/candidates";
import type { LeadView } from "@/lib/pin-view";
import { STOCK_META } from "@/lib/status";
import type { HeardField } from "@/lib/voice-draft";
import { TRANSCRIPT_MAX, type VoiceExtraction } from "@/lib/voice-parse";

type Phase =
  | { kind: "ready" }
  | { kind: "reading"; transcript: string }
  | { kind: "done"; transcript: string; extraction: VoiceExtraction; heard: HeardField[] }
  | { kind: "failed"; transcript: string; message: string };

async function parseNote(
  transcript: string
): Promise<{ ok: true; extraction: VoiceExtraction } | { ok: false; message: string }> {
  try {
    const response = await fetch("/api/voice-parse", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ transcript }),
    });
    const body = (await response.json().catch(() => null)) as
      | { extraction?: VoiceExtraction; error?: string }
      | null;
    if (response.ok && body?.extraction) return { ok: true, extraction: body.extraction };
    return { ok: false, message: body?.error ?? "Couldn't read that note right now. Fill in the form below." };
  } catch {
    return { ok: false, message: "You seem to be offline. Fill in the form below." };
  }
}

/**
 * Say the sighting instead of tapping it in. The note only fills the form;
 * the user still checks it and saves with the form's own button.
 */
export default function VoiceNote({
  matches,
  onFill,
  onUndo,
  onPickMatch,
}: {
  /** Known stores matching the spoken name and street, offered while no location is set. */
  matches: LeadView[];
  /** Applies a verified extraction to the form and returns the fields it filled. */
  onFill: (extraction: VoiceExtraction) => HeardField[];
  onUndo: () => void;
  onPickMatch: (view: LeadView) => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "ready" });
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");

  const submit = async (transcript: string) => {
    setTyping(false);
    setPhase({ kind: "reading", transcript });
    const result = await parseNote(transcript);
    if (!result.ok) {
      setPhase({ kind: "failed", transcript, message: result.message });
      return;
    }
    const heard = onFill(result.extraction);
    setPhase({ kind: "done", transcript, extraction: result.extraction, heard });
  };

  const speech = useSpeechRecognition((transcript) => void submit(transcript));
  const listening = speech.state === "listening";
  const showTyping = typing || !speech.supported;

  const restart = () => {
    if (!speech.supported) return openTyping();
    if (phase.kind === "done") onUndo();
    listen();
  };

  const undo = () => {
    onUndo();
    setPhase({ kind: "ready" });
  };

  const openTyping = () => {
    speech.cancel();
    if (phase.kind === "done") onUndo();
    setTyped(phase.kind === "ready" ? speech.transcript : phase.transcript);
    setPhase({ kind: "ready" });
    setTyping(true);
  };

  const listen = () => {
    setTyping(false);
    setPhase({ kind: "ready" });
    speech.start();
  };

  const sendTyped = () => {
    const text = typed.replace(/\s+/g, " ").trim();
    if (text) void submit(text);
  };

  if (phase.kind === "reading") {
    return (
      <Card>
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 flex-none place-items-center rounded-full bg-press text-accent-ink">
            <LoaderCircle size={18} className="spin" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">Reading your note…</p>
            <Transcript text={phase.transcript} />
          </div>
        </div>
      </Card>
    );
  }

  if (phase.kind === "done") {
    const chips = heardChips(phase.extraction, phase.heard);
    return (
      <Card>
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-press text-accent-ink">
            <Mic size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">
              {chips.length > 0 ? "Filled from your note" : "Didn't catch any pin details"}
            </p>
            <Transcript text={phase.transcript} />
          </div>
          <div className="flex flex-none gap-1">
            {chips.length > 0 && (
              <SmallButton label="Undo" onClick={undo}>
                <Undo2 size={13} />
              </SmallButton>
            )}
            <SmallButton label="Try again" onClick={restart}>
              <RotateCcw size={13} />
            </SmallButton>
          </div>
        </div>
        {chips.length > 0 ? (
          <>
            <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Filled from your note">
              {chips.map((chip) => (
                <li
                  key={chip.key}
                  className="rounded-full px-2.5 py-1 text-[11px] font-semibold"
                  style={{
                    color: chip.ink ?? "var(--ink)",
                    background: chip.wash ?? "var(--hover)",
                    boxShadow: "inset 0 0 0 1px var(--line)",
                  }}
                >
                  {chip.label}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] leading-snug text-ink-faint">
              Only what you said is filled in. Check it, set the location, then drop the pin.
            </p>
          </>
        ) : (
          <p className="mt-2 text-[11px] leading-snug text-ink-faint">
            Try again with the store, what was on the shelf and the price, or fill in the form.
          </p>
        )}
        {matches.length > 0 && (
          <div className="mt-3">
            <p className="eyebrow mb-1.5">Is it one of these?</p>
            <ul className="space-y-1">
              {matches.map((view) => (
                <li key={view.lead.id}>
                  <button
                    type="button"
                    onClick={() => onPickMatch(view)}
                    className="btn-ghost flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left"
                  >
                    <MapPin size={14} className="flex-none text-accent-ink" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-ink">{view.lead.name}</span>
                      <span className="block truncate text-[11px] text-ink-faint">
                        {[view.lead.address ?? view.hood, categoryLabel(view.lead.category)]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span className="text-[11px] font-semibold text-accent-ink">Use</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    );
  }

  if (showTyping) {
    return (
      <Card>
        <label htmlFor="voice-typed" className="eyebrow mb-1.5 block">
          Quick note
        </label>
        <textarea
          id="voice-typed"
          className="input min-h-[60px] resize-none"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              sendTyped();
            }
          }}
          placeholder="7-Eleven on Market, cool mint and citrus 6mg, about seven bucks"
          maxLength={TRANSCRIPT_MAX}
          rows={2}
          autoFocus={typing}
        />
        {phase.kind === "failed" && <p className="mt-1.5 text-xs text-stock-low-ink">{phase.message}</p>}
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={sendTyped}
            disabled={!typed.trim()}
            className="btn-accent flex-1 rounded-xl py-2.5 text-xs font-bold"
          >
            Fill the form from my note
          </button>
          {speech.supported && (
            <SmallButton label="Speak instead" onClick={listen}>
              <Mic size={13} />
            </SmallButton>
          )}
        </div>
      </Card>
    );
  }

  const message = phase.kind === "failed" ? phase.message : speech.state === "error" ? speech.error : null;
  return (
    <Card>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={listening ? speech.stop : listen}
          aria-label={listening ? "Stop listening" : "Say it"}
          aria-pressed={listening}
          className="btn-accent relative grid h-11 w-11 flex-none place-items-center rounded-full"
        >
          {listening && <span className="voice-ping" aria-hidden />}
          {listening ? <Square size={14} fill="currentColor" /> : <Mic size={18} />}
        </button>
        <div className="min-w-0 flex-1" aria-live="polite">
          {listening ? (
            <>
              <p className="text-sm font-semibold text-ink">Listening… pause when you&apos;re done</p>
              {speech.transcript ? (
                <Transcript text={speech.transcript} />
              ) : (
                <p className="text-[11px] text-ink-faint">Store, flavors, price, how much stock</p>
              )}
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-ink">Say it instead</p>
              <p className="truncate text-[11px] text-ink-faint">
                “7-Eleven on Market, cool mint and citrus, about seven bucks”
              </p>
            </>
          )}
        </div>
        <SmallButton label="Type a note" onClick={openTyping}>
          <Keyboard size={13} />
        </SmallButton>
      </div>
      {message && <p className="mt-2 text-xs text-stock-low-ink">{message}</p>}
    </Card>
  );
}

interface Chip {
  key: string;
  label: string;
  ink?: string;
  wash?: string;
}

function heardChips(extraction: VoiceExtraction, heard: HeardField[]): Chip[] {
  const chips: Chip[] = [];
  if (heard.includes("name") && extraction.name) chips.push({ key: "name", label: extraction.name });
  if (heard.includes("status") && extraction.status) {
    const meta = STOCK_META[extraction.status];
    chips.push({ key: "status", label: meta.label, ink: meta.ink, wash: meta.wash });
  }
  if (heard.includes("price") && extraction.price) {
    chips.push({ key: "price", label: extraction.price.range.replace(/\s/g, "") });
  }
  if (heard.includes("flavors")) {
    for (const flavor of extraction.flavors) chips.push({ key: `flavor-${flavor}`, label: flavor });
  }
  if (heard.includes("notes") && extraction.notes) chips.push({ key: "notes", label: `Note: ${extraction.notes}` });
  return chips;
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <section className="well rounded-2xl p-3" aria-label="Voice note">
      {children}
    </section>
  );
}

function Transcript({ text }: { text: string }) {
  return <p className="mt-0.5 line-clamp-2 text-[12px] italic leading-snug text-ink-dim">“{text}”</p>;
}

function SmallButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="btn-ghost grid h-8 w-8 flex-none place-items-center rounded-full"
    >
      {children}
    </button>
  );
}
