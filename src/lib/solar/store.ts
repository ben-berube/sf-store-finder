/**
 * The live solar clock. Owns the mode, follows the San Francisco sun minute by
 * minute, and eases the displayed theme toward wherever it should be so that
 * no change, whether a mode tap, a scrub or a flavor switch, ever lands as a
 * jump.
 *
 * Browser-only. React reads it through `useSolar`; the canvas map subscribes
 * to frames directly.
 */

import { mixLab, type Lab } from "./color";
import { applyTheme } from "./apply";
import { SOLAR_MODE_KEY, parseSolarMode, solarMoment, type SolarMode, type SolarMoment } from "./moment";
import { elevationToT, phaseLabel, phaseOf, type SolarPhase } from "./phase";
import { formatMinutes, formatSfTime, sfClock, sfTimeOnSameDay, sunDay, sunPosition, type SunDay } from "./sun";
import { NEUTRAL_ACCENT, buildTheme, skyAt, type AccentInput, type SolarTheme } from "./theme";

export interface SolarView {
  mode: SolarMode;
  /** Minutes past San Francisco midnight being previewed, or null. */
  scrub: number | null;
  /** True when the theme is following the real sun right now. */
  live: boolean;
  /** Where the theme is heading. The displayed theme eases toward it. */
  t: number;
  phase: SolarPhase;
  /** "Golden Hour" */
  phaseName: string;
  /** San Francisco time of the depicted moment: the real time, or the scrubbed one. "1:47 PM" */
  clock: string;
  /** Minutes past San Francisco midnight of the real time. */
  nowMinutes: number;
  /** Degrees of the depicted sun. */
  elevation: number;
  azimuth: number;
  rising: boolean;
  /** Ink polarity of the theme currently on screen. */
  polarity: "day" | "night";
  /** Today's events in minutes past San Francisco midnight; null when one does not occur. */
  sunriseMinutes: number | null;
  sunsetMinutes: number | null;
  noonMinutes: number;
  /** Today's sky from midnight to midnight, as CSS gradients for the scrubber track. */
  strip: DayStrip;
}

export interface DayStrip {
  /** Zenith colors, left to right. */
  top: string;
  /** Horizon colors, left to right. */
  bottom: string;
}

const STRIP_STEPS = 72;

function dayStrip(referenceMs: number): DayStrip {
  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i <= STRIP_STEPS; i++) {
    const minutes = (i / STRIP_STEPS) * 1440;
    const sky = skyAt(elevationToT(sunPosition(sfTimeOnSameDay(referenceMs, minutes)).elevation));
    const stop = " " + Math.round((i / STRIP_STEPS) * 10000) / 100 + "%";
    top.push(sky.top + stop);
    bottom.push(sky.bottom + stop);
  }
  return {
    top: "linear-gradient(90deg, " + top.join(", ") + ")",
    bottom: "linear-gradient(90deg, " + bottom.join(", ") + ")",
  };
}

type FrameListener = (theme: SolarTheme) => void;

const T_TIME_CONSTANT_MS = 170;
const T_MAX_SPEED_PER_SECOND = 1.6;
const ACCENT_TIME_CONSTANT_MS = 240;
const SETTLED = 0.0004;

function minutesOf(timeMs: number | null): number | null {
  return timeMs === null ? null : sfClock(timeMs).minutes;
}

function labDistance(a: Lab, b: Lab): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
}

class SolarStore {
  private mode: SolarMode = "auto";
  private scrub: number | null = null;
  private now = Date.now();
  private day: SunDay | null = null;
  private strip: DayStrip | null = null;
  private dayKey = "";

  private target: SolarMoment = solarMoment("auto", this.now);
  private shownT = this.target.t;
  private shownSun = { ...this.target.sun };
  private accentTarget: AccentInput = NEUTRAL_ACCENT;
  private shownAccent: AccentInput = NEUTRAL_ACCENT;

  private theme: SolarTheme = buildTheme({ t: this.shownT, sun: this.shownSun });
  private view: SolarView | null = null;

  private listeners = new Set<() => void>();
  private frameListeners = new Set<FrameListener>();
  private users = 0;
  private frame = 0;
  private lastFrame = 0;
  private minuteTimer = 0;

  // ── React subscription ──────────────────────────────────────────────────

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getView = (): SolarView => {
    if (!this.view) this.view = this.computeView();
    return this.view;
  };

  /** Called for every theme that reaches the screen, and once immediately. */
  onFrame(listener: FrameListener): () => void {
    this.frameListeners.add(listener);
    listener(this.theme);
    return () => this.frameListeners.delete(listener);
  }

  currentTheme(): SolarTheme {
    return this.theme;
  }

  // ── Lifecycle ───────────────────────────────────────────────────────────

  /** Starts the clock. Returns the matching stop; safe to call more than once. */
  start(): () => void {
    this.users += 1;
    if (this.users === 1) {
      try {
        this.mode = parseSolarMode(window.localStorage.getItem(SOLAR_MODE_KEY));
      } catch {
        this.mode = "auto";
      }
      this.now = Date.now();
      this.retarget();
      // The boot script already painted this exact state, so start settled.
      this.shownT = this.target.t;
      this.shownSun = { ...this.target.sun };
      this.render();
      this.scheduleMinute();
      document.addEventListener("visibilitychange", this.onVisibility);
      window.addEventListener("storage", this.onStorage);
    }
    return () => {
      this.users -= 1;
      if (this.users > 0) return;
      window.clearTimeout(this.minuteTimer);
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      document.removeEventListener("visibilitychange", this.onVisibility);
      window.removeEventListener("storage", this.onStorage);
    };
  }

  // ── Controls ────────────────────────────────────────────────────────────

  setMode(mode: SolarMode) {
    this.mode = mode;
    this.scrub = null;
    try {
      window.localStorage.setItem(SOLAR_MODE_KEY, JSON.stringify(mode));
    } catch {
      // Storage is best-effort.
    }
    this.now = Date.now();
    this.retarget();
  }

  /** Previews a time of day in San Francisco. Not persisted. */
  scrubTo(minutes: number) {
    this.scrub = Math.min(1440, Math.max(0, minutes));
    this.retarget();
  }

  /** Drops the preview and returns to the selected mode. */
  endScrub() {
    if (this.scrub === null) return;
    this.scrub = null;
    this.now = Date.now();
    this.retarget();
  }

  setAccent(accent: AccentInput) {
    this.accentTarget = accent;
    this.animate();
  }

  // ── Internals ───────────────────────────────────────────────────────────

  private today(): SunDay {
    const clock = sfClock(this.now);
    const key = clock.year + "-" + clock.month + "-" + clock.day;
    if (!this.day || key !== this.dayKey) {
      this.day = sunDay(this.now);
      this.strip = null;
      this.dayKey = key;
    }
    return this.day;
  }

  private todayStrip(): DayStrip {
    this.today();
    if (!this.strip) this.strip = dayStrip(this.now);
    return this.strip;
  }

  private retarget() {
    this.target = solarMoment(this.mode, this.now, this.scrub, this.today());
    this.notify();
    this.animate();
  }

  private notify() {
    this.view = null;
    for (const listener of this.listeners) listener();
  }

  private computeView(): SolarView {
    const day = this.today();
    const { target } = this;
    const phase = phaseOf(target.t);
    return {
      mode: this.mode,
      scrub: this.scrub,
      live: this.mode === "auto" && this.scrub === null,
      t: target.t,
      phase,
      phaseName: phaseLabel(phase, target.rising),
      clock: this.scrub === null ? formatSfTime(this.now) : formatMinutes(this.scrub),
      nowMinutes: sfClock(this.now).minutes,
      elevation: target.elevation,
      azimuth: target.azimuth,
      rising: target.rising,
      polarity: this.theme.polarity,
      sunriseMinutes: minutesOf(day.sunrise),
      sunsetMinutes: minutesOf(day.sunset),
      noonMinutes: sfClock(day.solarNoon).minutes,
      strip: this.todayStrip(),
    };
  }

  private scheduleMinute() {
    window.clearTimeout(this.minuteTimer);
    const untilNextMinute = 60_000 - (Date.now() % 60_000) + 40;
    this.minuteTimer = window.setTimeout(this.onMinute, untilNextMinute);
  }

  private onMinute = () => {
    this.now = Date.now();
    this.retarget();
    this.scheduleMinute();
  };

  private onVisibility = () => {
    if (document.visibilityState !== "visible") return;
    this.onMinute();
  };

  private onStorage = (event: StorageEvent) => {
    if (event.key !== SOLAR_MODE_KEY) return;
    const mode = parseSolarMode(event.newValue);
    if (mode === this.mode) return;
    this.mode = mode;
    this.scrub = null;
    this.retarget();
  };

  private settled(): boolean {
    return (
      Math.abs(this.target.t - this.shownT) < SETTLED &&
      Math.abs(this.target.sun.x - this.shownSun.x) < 0.002 &&
      Math.abs(this.target.sun.y - this.shownSun.y) < 0.002 &&
      labDistance(this.accentTarget.day, this.shownAccent.day) < 0.002 &&
      labDistance(this.accentTarget.night, this.shownAccent.night) < 0.002
    );
  }

  private snap() {
    this.shownT = this.target.t;
    this.shownSun = { ...this.target.sun };
    this.shownAccent = this.accentTarget;
  }

  private animate() {
    if (this.users === 0 || this.frame) return;
    if (this.settled()) {
      this.snap();
      this.render();
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.snap();
      this.render();
      return;
    }
    this.lastFrame = 0;
    this.frame = requestAnimationFrame(this.step);
  }

  private step = (time: number) => {
    this.frame = 0;
    const dt = this.lastFrame ? Math.min(64, time - this.lastFrame) : 16;
    this.lastFrame = time;

    const gap = this.target.t - this.shownT;
    const eased = gap * (1 - Math.exp(-dt / T_TIME_CONSTANT_MS));
    const limit = (T_MAX_SPEED_PER_SECOND * dt) / 1000;
    this.shownT += Math.max(-limit, Math.min(limit, eased));

    const follow = 1 - Math.exp(-dt / T_TIME_CONSTANT_MS);
    this.shownSun = {
      x: this.shownSun.x + (this.target.sun.x - this.shownSun.x) * follow,
      y: this.shownSun.y + (this.target.sun.y - this.shownSun.y) * follow,
    };

    const blend = 1 - Math.exp(-dt / ACCENT_TIME_CONSTANT_MS);
    this.shownAccent = {
      day: mixLab(this.shownAccent.day, this.accentTarget.day, blend),
      night: mixLab(this.shownAccent.night, this.accentTarget.night, blend),
    };

    if (this.settled()) {
      this.snap();
      this.render();
      return;
    }
    this.render();
    this.frame = requestAnimationFrame(this.step);
  };

  private render() {
    const previous = this.theme.polarity;
    this.theme = buildTheme({ t: this.shownT, accent: this.shownAccent, sun: this.shownSun });
    applyTheme(this.theme, document.documentElement);
    for (const listener of this.frameListeners) listener(this.theme);
    if (this.theme.polarity !== previous) this.notify();
  }
}

export const solar = new SolarStore();

/** What the server renders: steady daylight, with no clock in it. */
export const SERVER_SOLAR_VIEW: SolarView = {
  mode: "auto",
  scrub: null,
  live: true,
  t: 1,
  phase: "sunlit",
  phaseName: "Sunlit",
  clock: "",
  nowMinutes: 720,
  elevation: 45,
  azimuth: 180,
  rising: false,
  polarity: "day",
  sunriseMinutes: null,
  sunsetMinutes: null,
  noonMinutes: 720,
  strip: { top: "none", bottom: "none" },
};
