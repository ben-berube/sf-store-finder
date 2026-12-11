import { sql } from "@vercel/postgres";
import type { DataMode } from "@/lib/types";
import { createPinsRepo, type PinsBackend } from "./pins-repo";
import { previewStore } from "./preview-store";

/** True when a Postgres connection is configured for this deployment. */
export function hasDatabase(): boolean {
  return Boolean(process.env.POSTGRES_URL);
}

export function dataMode(): DataMode {
  return hasDatabase() ? "live" : "sample";
}

const postgres = createPinsRepo(sql);

/** Postgres when configured; otherwise the clearly labeled sample store. */
export function pinsBackend(): PinsBackend {
  return hasDatabase() ? postgres : previewStore;
}
