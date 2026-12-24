/** Zyn groups: open to everyone, ranked by the points their members earn at Zap stores. */

/** Points for a store visit, once per store per San Francisco day. */
export const VISIT_POINTS = 10;
/** Extra points the first time a scout ever visits that store. */
export const FIRST_VISIT_BONUS = 5;
/** Extra points when the visit is a new pin the scout just dropped there. */
export const NEW_PIN_BONUS = 10;
/** A new pin earns the bonus only when the visit is recorded this soon after it was dropped. */
export const NEW_PIN_WINDOW_MINUTES = 15;

export const MAX_GROUPS_PER_SCOUT = 5;
export const GROUP_NAME_MIN = 3;
export const GROUP_NAME_MAX = 32;

export const POINTS_RULES: ReadonlyArray<{ points: number; text: string }> = [
  { points: VISIT_POINTS, text: "Visit a Zap store: check in while you're there (once per store per day)" },
  { points: FIRST_VISIT_BONUS, text: "Bonus the first time you visit a store" },
  { points: NEW_PIN_BONUS, text: "Bonus for dropping a new pin at the store you're in" },
];

export interface GroupTier {
  name: string;
  min: number;
}

export const GROUP_TIERS: readonly GroupTier[] = [
  { name: "Loose Pouch", min: 0 },
  { name: "Fresh Tin", min: 100 },
  { name: "Tin Stack", min: 300 },
  { name: "Mint Condition", min: 750 },
  { name: "Fog Legends", min: 1500 },
  { name: "Celestial", min: 3000 },
];

export interface TierProgress {
  tier: GroupTier;
  next: GroupTier | null;
  /** 0 to 1 toward the next tier; 1 at the top tier. */
  progress: number;
  toNext: number;
}

export function tierFor(points: number): TierProgress {
  let index = 0;
  for (let i = 0; i < GROUP_TIERS.length; i += 1) {
    if (points >= GROUP_TIERS[i].min) index = i;
  }
  const tier = GROUP_TIERS[index];
  const next = GROUP_TIERS[index + 1] ?? null;
  if (!next) return { tier, next, progress: 1, toNext: 0 };
  return {
    tier,
    next,
    progress: (points - tier.min) / (next.min - tier.min),
    toNext: next.min - points,
  };
}

/** Join codes avoid look-alike characters (0/O, 1/I/L) so they can be read aloud and typed. */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const GROUP_CODE_LENGTH = 6;

export function generateGroupCode(random: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < GROUP_CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length) % CODE_ALPHABET.length];
  }
  return code;
}

/** Uppercases and strips spaces and dashes; null when it can't be a code. */
export function normalizeGroupCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.toUpperCase().replace(/[\s-]/g, "");
  return code.length === GROUP_CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c))
    ? code
    : null;
}

export type NameCheck = { ok: true; name: string } | { ok: false; error: string };

export function normalizeGroupName(raw: unknown): NameCheck {
  if (typeof raw !== "string") return { ok: false, error: "name is required" };
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < GROUP_NAME_MIN || name.length > GROUP_NAME_MAX) {
    return { ok: false, error: `Group names are ${GROUP_NAME_MIN} to ${GROUP_NAME_MAX} characters` };
  }
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{Emoji_Presentation} .,!&'_-]*$/u.test(name)) {
    return { ok: false, error: "Use letters, numbers, spaces and . , ! & ' _ -" };
  }
  return { ok: true, name };
}

export interface GroupSummary {
  id: string;
  name: string;
  code: string;
  members: number;
  points: number;
  rank: number;
  created_at: string;
  /** Present when the request is from a scout. */
  joined?: boolean;
}

export interface GroupMember {
  scout_id: string;
  handle: string;
  joined_at: string;
  points: number;
  visits: number;
  rank: number;
}

export interface GroupDetail extends GroupSummary {
  /** How many groups there are, for "#3 of 12". */
  groupCount: number;
  leaderboard: GroupMember[];
}

export function inviteUrl(origin: string, code: string): string {
  return `${origin}/?group=${code}`;
}
