import { isTokenShaped, type Scout } from "./scouts";
import { readStored, writeStored } from "./storage";

/**
 * The scout on this device. The key lives in localStorage: on iOS the
 * home-screen app keeps it (Safari's 7-day storage cap doesn't apply to
 * installed web apps), but Safari and the home-screen app have separate
 * storage, so the hub offers the key for copying between them.
 */

const STORAGE_KEY = "zap.scout.v1";

interface Stored {
  token: string;
  scout: Scout;
}

export type ScoutState =
  | { status: "none" }
  | { status: "creating" }
  | { status: "ready"; token: string; scout: Scout }
  | { status: "unavailable"; reason: "no_database" | "error"; message: string };

let state: ScoutState = { status: "none" };
let loaded = false;
let creating: Promise<Stored | null> | null = null;
const listeners = new Set<() => void>();

function emit(next: ScoutState) {
  state = next;
  for (const listener of listeners) listener();
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  const stored = readStored<Stored | null>(STORAGE_KEY, null);
  if (stored && isTokenShaped(stored.token) && stored.scout?.id) {
    state = { status: "ready", token: stored.token, scout: stored.scout };
  }
}

export function subscribeScout(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getScoutState(): ScoutState {
  load();
  return state;
}

const SERVER_STATE: ScoutState = { status: "none" };
export function getServerScoutState(): ScoutState {
  return SERVER_STATE;
}

function save(stored: Stored) {
  writeStored(STORAGE_KEY, stored);
  emit({ status: "ready", token: stored.token, scout: stored.scout });
}

async function create(): Promise<Stored | null> {
  emit({ status: "creating" });
  try {
    const response = await fetch("/api/scouts", { method: "POST" });
    const body = (await response.json().catch(() => ({}))) as {
      token?: string;
      scout?: Scout;
      error?: string;
      code?: string;
    };
    if (response.ok && body.token && body.scout) {
      const stored = { token: body.token, scout: body.scout };
      save(stored);
      return stored;
    }
    emit({
      status: "unavailable",
      reason: body.code === "NO_DATABASE" ? "no_database" : "error",
      message: body.error ?? `Request failed (${response.status})`,
    });
  } catch (error) {
    emit({ status: "unavailable", reason: "error", message: error instanceof Error ? error.message : "Offline" });
  }
  return null;
}

/** The scout on this device, created on first use. Null in preview mode or offline. */
export async function ensureScout(): Promise<Stored | null> {
  const current = getScoutState();
  if (current.status === "ready") return { token: current.token, scout: current.scout };
  if (current.status === "unavailable" && current.reason === "no_database") return null;
  creating ??= create().finally(() => {
    creating = null;
  });
  return creating;
}

/** `Authorization` for this device's scout, creating the account if needed. Empty when unavailable. */
export async function scoutHeaders(): Promise<Record<string, string>> {
  const scout = await ensureScout();
  return scout ? { Authorization: `Bearer ${scout.token}` } : {};
}

/** A fetch that carries this device's scout key. */
export async function scoutFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const auth = await scoutHeaders();
  return fetch(input, {
    ...init,
    headers: { "Content-Type": "application/json", ...auth, ...(init.headers as Record<string, string>) },
  });
}

export function updateScout(scout: Scout) {
  const current = getScoutState();
  if (current.status === "ready") save({ token: current.token, scout });
}

/**
 * Switches this device to an existing scout by its key, after checking the
 * key with the server. Returns an error message, or null on success.
 */
export async function switchToDeviceKey(raw: string): Promise<string | null> {
  const token = raw.trim();
  if (!isTokenShaped(token)) return "That doesn't look like a Zap device key.";
  try {
    const response = await fetch("/api/scouts/me", { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 401) return "No scout has that key.";
    if (!response.ok) return `Couldn't check the key (${response.status}).`;
    const body = (await response.json()) as { scout: Scout };
    save({ token, scout: body.scout });
    return null;
  } catch {
    return "You're offline. Try again in a moment.";
  }
}
