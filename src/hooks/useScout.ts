import { useSyncExternalStore } from "react";
import { getScoutState, getServerScoutState, subscribeScout, type ScoutState } from "@/lib/scout-client";

/** The scout account on this device, kept in sync across components. */
export function useScout(): ScoutState {
  return useSyncExternalStore(subscribeScout, getScoutState, getServerScoutState);
}
