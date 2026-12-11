import { useCallback, useEffect, useState } from "react";
import type { LatLng } from "@/lib/types";

export type GeoStatus = "idle" | "locating" | "ready" | "denied" | "unavailable";

/**
 * Location is requested lazily (on "Nearest" or the locate button) so the
 * browser prompt never appears unprompted. If permission was already granted,
 * the position is picked up silently on load.
 */
export function useGeolocation() {
  const [location, setLocation] = useState<LatLng | null>(null);
  const [status, setStatus] = useState<GeoStatus>("idle");

  const request = useCallback(
    () =>
      new Promise<LatLng | null>((resolve) => {
        if (!("geolocation" in navigator)) {
          setStatus("unavailable");
          resolve(null);
          return;
        }
        setStatus("locating");
        navigator.geolocation.getCurrentPosition(
          (position) => {
            const point = { lat: position.coords.latitude, lng: position.coords.longitude };
            setLocation(point);
            setStatus("ready");
            resolve(point);
          },
          (error) => {
            setStatus(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable");
            resolve(null);
          },
          { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 }
        );
      }),
    []
  );

  useEffect(() => {
    let cancelled = false;
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((result) => {
        if (!cancelled && result.state === "granted") void request();
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [request]);

  return { location, status, request };
}
