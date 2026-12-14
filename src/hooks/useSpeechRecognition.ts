"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** The slice of the Web Speech API we use; TypeScript's DOM lib does not declare it. */
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function recognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export type ListenState = "idle" | "listening" | "error";

function errorMessage(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone access is blocked. Type the note instead.";
    case "no-speech":
      return "Didn't hear anything. Try again or type the note.";
    case "audio-capture":
      return "No microphone found. Type the note instead.";
    case "network":
      return "Speech recognition needs a connection. Type the note instead.";
    default:
      return "Speech recognition stopped. Try again or type the note.";
  }
}

/**
 * Browser speech-to-text. Listening ends on a natural pause (or `stop()`), and
 * `onFinal` gets the transcript; nothing is uploaded by this hook.
 */
export function useSpeechRecognition(onFinal: (transcript: string) => void) {
  const [supported] = useState(() => recognitionCtor() !== null);
  const [state, setState] = useState<ListenState>("idle");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const active = useRef<SpeechRecognitionLike | null>(null);
  const onFinalRef = useRef(onFinal);

  useEffect(() => {
    onFinalRef.current = onFinal;
  });

  useEffect(() => () => active.current?.abort(), []);

  const start = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    active.current?.abort();

    const recognition = new Ctor();
    recognition.lang = "en-US";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let heard = "";
    let failed = false;
    recognition.onresult = (event) => {
      heard = Array.from(event.results, (result) => result[0]?.transcript ?? "").join(" ").trim();
      setTranscript(heard);
    };
    recognition.onerror = (event) => {
      if (event.error === "aborted") return;
      failed = true;
      setError(errorMessage(event.error));
      setState("error");
    };
    recognition.onend = () => {
      if (active.current === recognition) active.current = null;
      if (failed) return;
      if (heard) {
        setState("idle");
        onFinalRef.current(heard);
      } else {
        setError(errorMessage("no-speech"));
        setState("error");
      }
    };

    active.current = recognition;
    setTranscript("");
    setError(null);
    setState("listening");
    try {
      recognition.start();
    } catch {
      active.current = null;
      setError(errorMessage("start"));
      setState("error");
    }
  }, []);

  const stop = useCallback(() => active.current?.stop(), []);

  const cancel = useCallback(() => {
    const recognition = active.current;
    active.current = null;
    if (recognition) {
      recognition.onend = null;
      recognition.abort();
    }
    setState("idle");
  }, []);

  return { supported, state, transcript, error, start, stop, cancel };
}
