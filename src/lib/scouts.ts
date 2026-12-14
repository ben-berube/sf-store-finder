/**
 * Scout accounts without sign-in: a device holds a secret token, and the
 * community sees only a handle. Shared by the API and the client.
 */

export interface Scout {
  id: string;
  handle: string;
  created_at: string;
}

export const SCOUT_HANDLE_MIN = 3;
export const SCOUT_HANDLE_MAX = 24;

/** Shown on contributions made before scout accounts existed, or without one. */
export const LEGACY_CONTRIBUTOR = "before scout accounts";

const ADJECTIVES = [
  "Foggy", "Neon", "Golden", "Misty", "Salty", "Breezy", "Hilly", "Sunset",
  "Midnight", "Copper", "Velvet", "Electric", "Quiet", "Lucky", "Swift", "Cosmic",
  "Rusty", "Mellow", "Bright", "Drifting", "Steep", "Cable", "Harbor", "Twilight",
];

const NOUNS = [
  "Sea Lion", "Pelican", "Parrot", "Cable Car", "Fogbank", "Seagull", "Coyote", "Raccoon",
  "Heron", "Otter", "Lantern", "Ferry", "Trolley", "Gull", "Sparrow", "Crab",
  "Cormorant", "Bison", "Hummingbird", "Lighthouse", "Moth", "Comet", "Satellite", "Owl",
];

/** "Foggy Sea Lion 27". `random` is injectable so tests are deterministic. */
export function generateHandle(random: () => number = Math.random): string {
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length) % list.length];
  const number = 10 + Math.floor(random() * 90);
  return `${pick(ADJECTIVES)} ${pick(NOUNS)} ${number}`;
}

const HANDLE_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} ._'-]*$/u;
const RESERVED = /^(?:you|admin|zap|sample|anonymous|before scout accounts)$/i;

export type HandleCheck = { ok: true; handle: string } | { ok: false; error: string };

/** Trims, collapses spaces and checks the allowed characters and length. */
export function normalizeHandle(raw: unknown): HandleCheck {
  if (typeof raw !== "string") return { ok: false, error: "handle is required" };
  const handle = raw.trim().replace(/\s+/g, " ");
  if (handle.length < SCOUT_HANDLE_MIN || handle.length > SCOUT_HANDLE_MAX) {
    return {
      ok: false,
      error: `Handles are ${SCOUT_HANDLE_MIN} to ${SCOUT_HANDLE_MAX} characters`,
    };
  }
  if (!HANDLE_PATTERN.test(handle)) {
    return {
      ok: false,
      error: "Use letters, numbers, spaces and . _ ' - (starting with a letter or number)",
    };
  }
  if (RESERVED.test(handle)) return { ok: false, error: "That handle is reserved" };
  return { ok: true, handle };
}

export const TOKEN_PREFIX = "zap_";

/** Device keys look like `zap_` + 43 base64url characters (32 random bytes). */
export function isTokenShaped(value: unknown): value is string {
  return typeof value === "string" && /^zap_[A-Za-z0-9_-]{43}$/.test(value);
}

/** Reads `Authorization: Bearer zap_…`. */
export function tokenFromHeader(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match && isTokenShaped(match[1]) ? match[1] : null;
}

/** Two-letter monogram for the avatar. */
export function handleInitials(handle: string): string {
  const words = handle.split(/\s+/).filter((word) => /\p{L}/u.test(word));
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return handle.slice(0, 2).toUpperCase();
}

/** Who a contribution is credited to: "you", their handle, or null when it has no scout. */
export function creditLabel(
  scoutId: string | null | undefined,
  handle: string | null | undefined,
  meId: string | null | undefined
): string | null {
  if (scoutId && meId && scoutId === meId) return "you";
  return handle ?? null;
}
