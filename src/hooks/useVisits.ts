import { useCallback, useState } from "react";
import { scoutFetch } from "@/lib/scout-client";
import type { LatLng, Pin } from "@/lib/types";
import type { Visit } from "@/lib/visits";
import { currentTripStart, noteLocation, restartTripAt } from "@/lib/walk-anchor";
import type { Position } from "@/lib/walks";

export type VisitOutcome =
  | { kind: "recorded"; visit: Visit }
  | { kind: "not_at_store"; metersAway: number }
  | { kind: "no_location" }
  | { kind: "unavailable" };

function currentPosition(): Promise<Position | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 15_000 }
    );
  });
}

/**
 * Turns check-ins and new pins into visits: reads the location once, at the
 * tap, and sends it with the trip start so the server can award points and
 * estimate the walk.
 */
export function useVisits() {
  const [lastVisit, setLastVisit] = useState<Visit | null>(null);
  const [version, setVersion] = useState(0);

  const record = useCallback(async (pin: Pin, kind: "checkin" | "pin"): Promise<VisitOutcome> => {
    if (pin.sample || pin.local) return { kind: "unavailable" };
    // Read the trip start before this fix can open a new one.
    const tripStart = currentTripStart();
    const position = await currentPosition();
    if (!position) return { kind: "no_location" };
    try {
      const response = await scoutFetch("/api/visits", {
        method: "POST",
        body: JSON.stringify({ pin_id: pin.id, kind, position, trip_start: tripStart }),
      });
      if (response.status === 422) {
        const body = (await response.json()) as { meters_away?: number };
        noteLocation(position);
        return { kind: "not_at_store", metersAway: body.meters_away ?? 0 };
      }
      if (!response.ok) return { kind: "unavailable" };
      const { visit } = (await response.json()) as { visit: Visit };
      restartTripAt({ lat: pin.lat, lng: pin.lng });
      setLastVisit(visit);
      setVersion((value) => value + 1);
      return { kind: "recorded", visit };
    } catch {
      return { kind: "unavailable" };
    }
  }, []);

  const logBought = useCallback(async (visitId: string, flavors: string[]): Promise<boolean> => {
    try {
      const response = await scoutFetch(`/api/visits/${visitId}`, {
        method: "PATCH",
        body: JSON.stringify({ flavors }),
      });
      if (!response.ok) return false;
      const { visit } = (await response.json()) as { visit: Visit };
      setLastVisit((current) => (current?.id === visit.id ? visit : current));
      setVersion((value) => value + 1);
      return true;
    } catch {
      return false;
    }
  }, []);

  const noteFix = useCallback((point: LatLng) => noteLocation(point), []);

  return { lastVisit, record, logBought, noteFix, version };
}
