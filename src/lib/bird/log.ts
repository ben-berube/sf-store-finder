/** The field log: recent identifications kept on this device only. */

import type { BirdId } from "./types";

export const BIRD_LOG_KEY = "zap.bird.log";
export const BIRD_LOG_MAX = 12;

export interface BirdLogEntry {
  id: string;
  /** Epoch milliseconds. */
  at: number;
  /** Small JPEG data URL. */
  thumb: string;
  result: BirdId;
}

export function addToLog(log: BirdLogEntry[], entry: BirdLogEntry, max = BIRD_LOG_MAX): BirdLogEntry[] {
  return [entry, ...log.filter((item) => item.id !== entry.id)].slice(0, max);
}

export function parseLog(value: unknown): BirdLogEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is BirdLogEntry =>
      Boolean(item) &&
      typeof item.id === "string" &&
      typeof item.at === "number" &&
      typeof item.thumb === "string" &&
      typeof item.result?.birdFound === "boolean",
  );
}
