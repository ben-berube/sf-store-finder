import { useEffect, useMemo, useState } from "react";
import {
  excludeVerified,
  type Candidate,
  type CandidatesMeta,
  type CandidatesResponse,
} from "@/lib/candidates";
import type { Pin } from "@/lib/types";

const REFRESH_DELAY_MS = 5_000;
const MAX_REFRESH_POLLS = 6;

export interface CandidatesStore {
  /** Unverified leads with no verified sighting at the same store. */
  leads: Candidate[];
  meta: CandidatesMeta | null;
  status: "loading" | "ready" | "error";
}

/**
 * Loads the scout-radar leads. The API answers quickly with whatever it has
 * (cache or the bundled snapshot) and flags `meta.refreshing` while a live
 * OpenStreetMap fetch is still running, so this polls a few times to pick it up.
 */
export function useCandidates(pins: Pin[]): CandidatesStore {
  const [response, setResponse] = useState<CandidatesResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    let polls = 0;

    const load = async () => {
      try {
        const result = await fetch("/api/candidates");
        if (!result.ok) throw new Error(`candidates ${result.status}`);
        const body = (await result.json()) as CandidatesResponse;
        if (cancelled) return;
        setResponse(body);
        setFailed(false);
        if (body.meta.refreshing && polls < MAX_REFRESH_POLLS) {
          polls += 1;
          timer = window.setTimeout(load, REFRESH_DELAY_MS);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    void load();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  // Sample pins are invented, so they must not hide real stores. Everything else counts as verified.
  const verified = useMemo(() => pins.filter((pin) => !pin.sample), [pins]);

  const leads = useMemo(
    () => (response ? excludeVerified(response.candidates, verified) : []),
    [response, verified]
  );

  return {
    leads,
    meta: response?.meta ?? null,
    status: response ? "ready" : failed ? "error" : "loading",
  };
}
