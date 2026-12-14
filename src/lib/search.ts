/** Lowercases and strips accents and punctuation so "Bob's" matches "bobs". */
export function normalizeQuery(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9$+ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** In-order character matches score below this; every substring match scores at or above it. */
const LOOSE_MATCH_CEILING = 40;

/** True when the score came from a prefix, word or substring hit rather than scattered letters. */
export function isDirectMatch(score: number): boolean {
  return score >= LOOSE_MATCH_CEILING;
}

/**
 * Scores how well `query` matches `text`; 0 means no match. Both arguments
 * must already be normalized. Prefix and word-start matches rank highest,
 * then substrings, then in-order character matches (typo-tolerant "msn" → "mission").
 */
export function fuzzyScore(query: string, text: string): number {
  if (!query) return 1;
  if (!text) return 0;
  if (text === query) return 120;
  if (text.startsWith(query)) return 100 - Math.min(20, text.length - query.length) * 0.5;

  const at = text.indexOf(query);
  if (at > 0) {
    const wordStart = text[at - 1] === " ";
    return (wordStart ? 80 : 60) - Math.min(20, at) * 0.5;
  }

  const tokens = query.split(" ");
  if (tokens.length > 1 && tokens.every((token) => text.includes(token))) return 55;

  if (query.length < 3) return 0;
  let position = -1;
  let gaps = 0;
  for (const char of query) {
    if (char === " ") continue;
    const next = text.indexOf(char, position + 1);
    if (next === -1) return 0;
    if (position >= 0) gaps += next - position - 1;
    position = next;
  }
  const score = LOOSE_MATCH_CEILING - gaps * 3;
  return score > 12 ? score : 0;
}

/** Best score across several fields, with later fields weighted slightly lower. */
export function bestScore(query: string, fields: Array<string | null | undefined>): number {
  let best = 0;
  fields.forEach((field, index) => {
    if (!field) return;
    const score = fuzzyScore(query, normalizeQuery(field)) * (index === 0 ? 1 : 0.8);
    if (score > best) best = score;
  });
  return best;
}
