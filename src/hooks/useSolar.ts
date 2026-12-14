"use client";

import { useSyncExternalStore } from "react";
import { SERVER_SOLAR_VIEW, solar, type SolarView } from "@/lib/solar/store";

function serverView(): SolarView {
  return SERVER_SOLAR_VIEW;
}

/** The solar clock: mode, phase, San Francisco time and today's sun events. */
export function useSolar(): SolarView {
  return useSyncExternalStore(solar.subscribe, solar.getView, serverView);
}
