/**
 * The Easter egg trigger: a run of quick taps on the sign. A run breaks when
 * the gap between two taps is longer than `TAP_GAP_MS`, so ordinary taps on the
 * logo never add up to a switch.
 */

export const TAPS_TO_UNLOCK = 5;
export const TAP_GAP_MS = 700;
/** From this tap on, the sign hints that something is about to happen. */
export const TAPS_BEFORE_HINT = 3;

export interface TapRun {
  count: number;
  lastAt: number;
}

export const NO_TAPS: TapRun = { count: 0, lastAt: 0 };

export interface TapResult {
  run: TapRun;
  unlocked: boolean;
  /** Taps still needed, shown once the hint is on. */
  remaining: number;
  hint: boolean;
}

export function registerTap(run: TapRun, now: number): TapResult {
  const continues = run.count > 0 && now - run.lastAt <= TAP_GAP_MS && now >= run.lastAt;
  const count = continues ? run.count + 1 : 1;
  if (count >= TAPS_TO_UNLOCK) {
    return { run: NO_TAPS, unlocked: true, remaining: 0, hint: false };
  }
  return {
    run: { count, lastAt: now },
    unlocked: false,
    remaining: TAPS_TO_UNLOCK - count,
    hint: count >= TAPS_BEFORE_HINT,
  };
}
