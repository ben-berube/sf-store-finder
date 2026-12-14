/**
 * Entry point of the pre-paint boot script. It runs inline, before the first
 * paint, so the page never shows the wrong time of day and then corrects
 * itself. `scripts/build-solar-boot.mjs` bundles this file into
 * `boot-script.generated.ts`.
 */

import { applyTheme } from "./apply";
import { SOLAR_MODE_KEY, parseSolarMode, solarMoment } from "./moment";
import { buildTheme } from "./theme";

try {
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(SOLAR_MODE_KEY);
  } catch {
    // Storage can be blocked; live mode is the right default.
  }
  const moment = solarMoment(parseSolarMode(stored), Date.now());
  applyTheme(buildTheme({ t: moment.t, sun: moment.sun }), document.documentElement);
} catch {
  // The server-rendered daylight theme stays in place.
}
