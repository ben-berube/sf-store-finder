import { useCallback, useSyncExternalStore } from "react";

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query]
  );

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false
  );
}

export function useViewportSize(): { width: number; height: number } {
  const width = useSyncExternalStore(
    subscribeResize,
    () => window.innerWidth,
    () => 1280
  );
  const height = useSyncExternalStore(
    subscribeResize,
    () => window.innerHeight,
    () => 800
  );
  return { width, height };
}

function subscribeResize(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}
