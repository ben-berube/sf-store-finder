import { FLAVORS, flavorByName } from "./flavors";
import { PRICE_TIERS, priceTier } from "./pricing";
import type { CheckInReport, PriceRange } from "./types";

export const TRANSCRIPT_MAX = 600;

/** What `POST /api/voice-parse` returns: only values the speaker said and the server could verify. */
export interface VoiceExtraction {
  name: string | null;
  /** Street, cross street or neighborhood as spoken. Ranks store matches; never saved as the address. */
  locationHint: string | null;
  status: CheckInReport | null;
  price: { range: PriceRange; amount: number } | null;
  flavors: string[];
  /** e.g. "6mg". There is no strength column, so it is written into the notes. */
  strength: string | null;
  notes: string | null;
  /** Values the model returned that failed the grounding check, with the reason. */
  dropped: string[];
}

export const EMPTY_EXTRACTION: VoiceExtraction = {
  name: null,
  locationHint: null,
  status: null,
  price: null,
  flavors: [],
  strength: null,
  notes: null,
  dropped: [],
};

/** Collapses whitespace and caps the length. `null` when there is nothing to parse. */
export function parseTranscript(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const tidy = value.replace(/\s+/g, " ").trim();
  if (!tidy || tidy.length > TRANSCRIPT_MAX) return null;
  return tidy;
}

const REPORTS: readonly CheckInReport[] = ["in_stock", "limited", "out_of_stock", "not_carried"];

const quoted = (extra: Record<string, unknown>, required: string[]) => ({
  anyOf: [
    {
      type: "object",
      properties: { ...extra, quote: { type: "string" } },
      required: [...required, "quote"],
      additionalProperties: false,
    },
    { type: "null" },
  ],
});

/** Strict JSON schema for Grok's structured output. Every value carries the words it came from. */
export const VOICE_SCHEMA = {
  type: "object",
  properties: {
    store: quoted({ name: { type: "string" } }, ["name"]),
    location_hint: quoted({ text: { type: "string" } }, ["text"]),
    stock: quoted({ value: { type: "string", enum: [...REPORTS] } }, ["value"]),
    price: quoted({ amount: { type: "number" } }, ["amount"]),
    flavors: {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string" }, quote: { type: "string" } },
        required: ["name", "quote"],
        additionalProperties: false,
      },
    },
    strength: quoted({ mg: { type: "number" } }, ["mg"]),
    other_notes: {
      type: "array",
      items: {
        type: "object",
        properties: { quote: { type: "string" } },
        required: ["quote"],
        additionalProperties: false,
      },
    },
  },
  required: ["store", "location_hint", "stock", "price", "flavors", "strength", "other_notes"],
  additionalProperties: false,
} as const;

export const VOICE_SYSTEM_PROMPT = `You turn a short spoken note from someone standing in a San Francisco store into fields for a Zyn nicotine pouch sighting.

Accuracy is the only thing that matters. Report only what the speaker explicitly said. Never guess, infer or fill in typical values. When something was not said, use null or an empty list.

For every value, "quote" must be the exact words from the transcript that state it, copied character for character.

- store: the store's name, e.g. "7-Eleven" for "seven eleven". null if no store was named.
- location_hint: the street, cross street or neighborhood the speaker gave for the store, e.g. "Market" for "on Market". null if none.
- stock: in_stock when they said Zyn was there or they had it, limited when they said it was low or only a few were left, out_of_stock when they said it was sold out or none today, not_carried when they said the store does not sell Zyn at all. null if they said nothing about stock.
- price: the price of ONE tin in US dollars, as a number ("about seven bucks" is 7, "seven fifty" is 7.5). If the price was for several tins, or no price was said, null.
- flavors: only flavors the speaker said were on the shelf. Use these names when the speaker said one of them: ${FLAVORS.map((f) => f.name).join(", ")}. Otherwise use the speaker's own words. Never turn a vague word into a specific flavor: "mint" alone stays "Mint", it is not Cool Mint or Spearmint. Do not list flavors they said were missing.
- strength: the nicotine strength in mg if they said one, e.g. 6 for "6mg" or "six milligrams". null otherwise.
- other_notes: up to three other short, useful details exactly as spoken, e.g. "behind the counter" or "cash only". Do not repeat anything already captured above.`;

export function voiceUserPrompt(transcript: string): string {
  return `Transcript:\n"""\n${transcript}\n"""`;
}

/** Lowercase words and numbers only, so quotes compare regardless of case and punctuation. */
export function normalizeSpoken(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/'/g, "")
    .replace(/(?<!\d)\.|\.(?!\d)/g, " ")
    .replace(/[^a-z0-9$. ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsPhrase(haystack: string, needle: string): boolean {
  return needle.length > 0 && ` ${haystack} `.includes(` ${needle} `);
}

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
};
const TEENS: Record<string, number> = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const DIGITS = /^\$?(\d+(?:\.\d+)?)[a-z]*$/;

/** Reads one number (digits, or words up to ninety-nine) starting at `i`. */
function readNumber(tokens: string[], i: number): { value: number; next: number } | null {
  const token = tokens[i];
  if (token === undefined) return null;
  const digits = token.match(DIGITS);
  if (digits) return { value: parseFloat(digits[1]), next: i + 1 };
  if (token in TENS) {
    const unit = tokens[i + 1];
    if (unit !== undefined && unit in UNITS && UNITS[unit] > 0) {
      return { value: TENS[token] + UNITS[unit], next: i + 2 };
    }
    return { value: TENS[token], next: i + 1 };
  }
  if (token in TEENS) return { value: TEENS[token], next: i + 1 };
  if (token in UNITS) return { value: UNITS[token], next: i + 1 };
  return null;
}

/**
 * Every amount a phrase could be saying: "seven" → 7, "$7.50" → 7.5,
 * "seven fifty" → 7, 50 and 7.5, "six and a half" → 6 and 6.5.
 */
export function spokenNumbers(text: string): number[] {
  const tokens = normalizeSpoken(text).split(" ");
  const found = new Set<number>();
  for (let i = 0; i < tokens.length; i++) {
    const first = readNumber(tokens, i);
    if (!first) continue;
    found.add(first.value);
    if (tokens[first.next] === "and" && tokens[first.next + 1] === "a" && tokens[first.next + 2] === "half") {
      found.add(first.value + 0.5);
    }
    const second = readNumber(tokens, first.next);
    if (second && Number.isInteger(first.value) && first.value <= 20 && second.value >= 10 && second.value <= 99 && Number.isInteger(second.value)) {
      found.add(Math.round((first.value + second.value / 100) * 100) / 100);
    }
    i = first.next - 1;
  }
  return [...found];
}

/** Store-name words with number words also written as digits, so "seven eleven" matches "7-Eleven". */
function nameTokens(text: string): Set<string> {
  const tokens = new Set<string>();
  for (const token of normalizeSpoken(text).split(" ")) {
    if (!token) continue;
    tokens.add(token);
    const number = readNumber([token], 0);
    if (number) tokens.add(String(number.value));
  }
  return tokens;
}

const NAME_FILLER = new Set(["the", "a", "an", "on", "at", "of", "and", "store", "shop", "market"]);

function titleCase(text: string): string {
  return text.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
}

type Raw = Record<string, unknown>;

function asObject(value: unknown): Raw | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : null;
}

function asText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed && trimmed.length <= max ? trimmed : null;
}

/**
 * The accuracy guarantee. Keeps a value only when its quote is really in the
 * transcript and the value is what the quote says; everything else is dropped
 * and reported, so an invented flavor, price, strength or stock never reaches the form.
 */
export function verifyExtraction(raw: unknown, transcript: string): VoiceExtraction {
  const heard = normalizeSpoken(transcript);
  const out: VoiceExtraction = { ...EMPTY_EXTRACTION, flavors: [], dropped: [] };
  const data = asObject(raw);
  if (!data) return out;
  const keptQuotes: string[] = [];

  const grounded = (value: unknown, label: string): string | null => {
    const object = asObject(value);
    if (!object) return null;
    const quote = asText(object.quote, TRANSCRIPT_MAX);
    const normalized = quote ? normalizeSpoken(quote) : "";
    if (!containsPhrase(heard, normalized)) {
      out.dropped.push(`${label}: quote "${quote ?? ""}" is not in the note`);
      return null;
    }
    return normalized;
  };

  const store = asObject(data.store);
  if (store) {
    const quote = grounded(store, "store");
    const name = asText(store.name, 120);
    if (quote && name) {
      const said = nameTokens(quote);
      const matches = [...nameTokens(name)].some((token) => !NAME_FILLER.has(token) && said.has(token));
      if (matches) {
        out.name = name;
        keptQuotes.push(quote);
      } else {
        out.dropped.push(`store: "${name}" is not what "${quote}" says`);
      }
    }
  }

  const hint = asObject(data.location_hint);
  if (hint) {
    const quote = grounded(hint, "location");
    const text = asText(hint.text, 80);
    if (quote && text && containsPhrase(quote, normalizeSpoken(text))) {
      out.locationHint = text;
      keptQuotes.push(quote);
    } else if (quote) {
      out.dropped.push(`location: "${text ?? ""}" is not in "${quote}"`);
    }
  }

  const stock = asObject(data.stock);
  if (stock) {
    const quote = grounded(stock, "stock");
    const value = stock.value;
    if (quote && typeof value === "string" && (REPORTS as readonly string[]).includes(value)) {
      out.status = value as CheckInReport;
      keptQuotes.push(quote);
    } else if (quote) {
      out.dropped.push(`stock: unknown value "${String(value)}"`);
    }
  }
  const notCarried = out.status === "not_carried";

  const price = asObject(data.price);
  if (price) {
    const quote = grounded(price, "price");
    const amount = price.amount;
    if (quote && typeof amount === "number") {
      const spoken = spokenNumbers(quote).some((value) => Math.abs(value - amount) < 0.005);
      const tier = priceTier(`$${amount}`);
      if (notCarried) {
        out.dropped.push("price: the store doesn't carry Zyn");
      } else if (!spoken) {
        out.dropped.push(`price: ${amount} is not a number said in "${quote}"`);
      } else if (amount < PRICE_TIERS[0].low || amount > 50 || !tier) {
        out.dropped.push(`price: ${amount} is outside the price ranges for one tin`);
      } else {
        out.price = { range: tier.range, amount };
        keptQuotes.push(quote);
      }
    }
  }

  if (Array.isArray(data.flavors)) {
    for (const entry of data.flavors) {
      const quote = grounded(entry, "flavor");
      const name = asText(asObject(entry)?.name, 40)?.replace(/\b\d+(?:\.\d+)?\s?mg\b/gi, "").trim();
      if (!quote || !name) continue;
      if (notCarried) {
        out.dropped.push(`flavor "${name}": the store doesn't carry Zyn`);
        continue;
      }
      const known =
        flavorByName(name) ??
        FLAVORS.find((flavor) => containsPhrase(normalizeSpoken(name), normalizeSpoken(flavor.name)));
      const flavorName = known ? known.name : titleCase(name);
      const said = containsPhrase(quote, normalizeSpoken(flavorName));
      if (!said || normalizeSpoken(flavorName) === "zyn") {
        out.dropped.push(`flavor "${name}" is not what "${quote}" says`);
      } else if (!out.flavors.includes(flavorName)) {
        out.flavors.push(flavorName);
        keptQuotes.push(quote);
      }
    }
  }

  const strength = asObject(data.strength);
  if (strength) {
    const quote = grounded(strength, "strength");
    const mg = strength.mg;
    if (quote && typeof mg === "number") {
      if (!spokenNumbers(quote).includes(mg)) {
        out.dropped.push(`strength: ${mg} mg is not said in "${quote}"`);
      } else if (mg < 1 || mg > 20) {
        out.dropped.push(`strength: ${mg} mg is out of range`);
      } else {
        out.strength = `${mg}mg`;
        keptQuotes.push(quote);
      }
    }
  }

  const extras: string[] = [];
  if (Array.isArray(data.other_notes)) {
    for (const entry of data.other_notes) {
      const quote = grounded(entry, "note");
      if (!quote || extras.length >= 3) continue;
      const original = asText(asObject(entry)?.quote, 80);
      const repeats = keptQuotes.some((kept) => containsPhrase(kept, quote) || containsPhrase(quote, kept));
      if (original && !repeats) {
        extras.push(original.replace(/[.,;:!?]+$/, ""));
        keptQuotes.push(quote);
      }
    }
  }

  const notes = [out.strength, ...extras].filter(Boolean).join(", ");
  out.notes = notes || null;
  return out;
}

/** True when the note gave the form nothing to fill. */
export function isEmptyExtraction(extraction: VoiceExtraction): boolean {
  return (
    !extraction.name &&
    !extraction.status &&
    !extraction.price &&
    extraction.flavors.length === 0 &&
    !extraction.notes
  );
}
