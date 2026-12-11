import { useCallback, useSyncExternalStore } from "react";

/** Subscribes to a CSS media query. `false` during server render. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    },
    [query]
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false
  );
}

const noop = () => () => {};

/** `false` on the server and during hydration, `true` once mounted. */
export function useMounted(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false
  );
}

let safeAreaBottom: number | null = null;

/** Reads `env(safe-area-inset-bottom)`, which CSS exposes but the DOM does not. */
function measureSafeAreaBottom(): number {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;bottom:0;left:0;width:0;height:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none";
  document.body.appendChild(probe);
  const height = probe.offsetHeight;
  probe.remove();
  return height;
}

function subscribeToSafeArea(listener: () => void) {
  const update = () => {
    safeAreaBottom = measureSafeAreaBottom();
    listener();
  };
  window.addEventListener("resize", update);
  window.addEventListener("orientationchange", update);
  return () => {
    window.removeEventListener("resize", update);
    window.removeEventListener("orientationchange", update);
  };
}

/** Height in px of the home-indicator area at the bottom of the screen. */
export function useSafeAreaBottom(): number {
  return useSyncExternalStore(
    subscribeToSafeArea,
    () => (safeAreaBottom ??= measureSafeAreaBottom()),
    () => 0
  );
}
