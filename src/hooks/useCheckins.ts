import { useEffect, useMemo, useState } from "react";
import type { CheckIn, Pin } from "@/lib/types";

const NO_ENTRIES: CheckIn[] = [];

/**
 * Stock history for one sighting: server history (when the pin exists there)
 * merged with check-ins that only live in this browser.
 */
export function useCheckins(
  pin: Pin,
  localEntries: CheckIn[] | undefined,
  version: number
): { entries: CheckIn[]; loading: boolean } {
  const serverBacked = !pin.local && !pin.pending;
  const requestKey = `${pin.id}:${version}`;
  const [loaded, setLoaded] = useState<{ key: string; pinId: string; entries: CheckIn[] } | null>(null);

  useEffect(() => {
    if (!serverBacked) return;
    const controller = new AbortController();
    fetch(`/api/pins/${pin.id}/checkins`, { signal: controller.signal, cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<CheckIn[]>) : []))
      .then((entries) => setLoaded({ key: requestKey, pinId: pin.id, entries }))
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ key: requestKey, pinId: pin.id, entries: [] });
      });
    return () => controller.abort();
  }, [pin.id, requestKey, serverBacked]);

  // Keep showing the previous history for the same pin while a refetch is in flight.
  const serverEntries = serverBacked && loaded?.pinId === pin.id ? loaded.entries : NO_ENTRIES;
  const local = localEntries ?? NO_ENTRIES;

  const entries = useMemo(
    () =>
      [...local, ...serverEntries].sort(
        (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
      ),
    [local, serverEntries]
  );

  return { entries, loading: serverBacked && loaded?.pinId !== pin.id };
}
