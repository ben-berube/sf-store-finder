"use client";

import { useEffect, useState } from "react";

let status: Promise<boolean> | null = null;

function voiceStatus(): Promise<boolean> {
  status ??= fetch("/api/voice-parse")
    .then((response) => (response.ok ? response.json() : { enabled: false }))
    .then((body: { enabled?: unknown }) => body.enabled === true)
    .catch(() => {
      status = null;
      return false;
    });
  return status;
}

/** Whether this deployment can parse voice notes (it has an xAI key). `null` while checking. */
export function useVoiceEnabled(): boolean | null {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    voiceStatus().then((value) => {
      if (live) setEnabled(value);
    });
    return () => {
      live = false;
    };
  }, []);
  return enabled;
}
