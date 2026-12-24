/**
 * Which app is on screen: the Zyn finder or bird mode. Kept in local storage so
 * a home-screen web app reopens in the mode it was left in.
 */

import { useSyncExternalStore } from "react";
import { readStored, writeStored } from "@/lib/storage";

export type AppMode = "zap" | "bird";

export const APP_MODE_KEY = "zap.mode";

export function parseAppMode(value: unknown): AppMode {
  return value === "bird" ? "bird" : "zap";
}

const listeners = new Set<() => void>();
let current: AppMode | null = null;

function read(): AppMode {
  if (current === null) current = parseAppMode(readStored<unknown>(APP_MODE_KEY, "zap"));
  return current;
}

export function setAppMode(mode: AppMode): void {
  current = mode;
  writeStored(APP_MODE_KEY, mode);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== APP_MODE_KEY) return;
    current = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The server cannot see local storage, so it always renders the finder's splash. */
export function useAppMode(): AppMode {
  return useSyncExternalStore(subscribe, read, () => "zap");
}
