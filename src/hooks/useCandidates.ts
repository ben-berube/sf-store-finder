import { useCallback, useEffect, useState } from "react";
import type { Candidate, CandidatesResponse, CandidateSourceMeta } from "@/lib/candidates";
import type { LoadState } from "./usePins";

/** Unverified leads from GET /api/candidates. */
export function useCandidates() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [sources, setSources] = useState<CandidateSourceMeta[]>([]);
  const [state, setState] = useState<LoadState>("loading");

  const load = useCallback(async () => {
    try {
      // The CDN may cache this route; the browser must not serve its own stale copy.
      const res = await fetch("/api/candidates", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as CandidatesResponse;
      setCandidates(data.candidates);
      setSources(data.meta.sources);
      // The route answers 200 even when every source is down.
      setState(data.meta.sources.some((s) => s.status !== "unavailable") ? "ready" : "error");
    } catch {
      setState("error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const retry = useCallback(() => {
    setState("loading");
    void load();
  }, [load]);

  return { candidates, sources, state, retry };
}
