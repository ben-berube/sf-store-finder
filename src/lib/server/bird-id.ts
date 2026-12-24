/**
 * Bird identification from one photo with Grok vision. The model fills a strict
 * schema; `normalizeBirdResult` then enforces the honesty rules on age, so they
 * hold even when the model drifts from its instructions.
 */

import type {
  AgeClass,
  BirdAge,
  BirdAlternative,
  BirdId,
  BirdSpecies,
  Confidence,
  ImageQuality,
  Plumage,
} from "@/lib/bird/types";
import { XAI_DEFAULT_MODEL, xaiStructured } from "./xai";

/** Vercel caps request bodies at 4.5 MB; the client sends about 0.5 MB. */
export const MAX_PHOTO_CHARS = 4_000_000;
export const BIRD_ID_TIMEOUT_MS = 45_000;
/** Identifications per client per minute. */
export const BIRD_ID_RATE_LIMIT = 12;

const PHOTO_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function birdModel(): string {
  return process.env.XAI_BIRD_MODEL?.trim() || XAI_DEFAULT_MODEL;
}

export type PhotoCheck = { ok: true; photo: string } | { ok: false; error: string };

export function checkPhoto(body: unknown): PhotoCheck {
  const photo = (body as { photo?: unknown } | null)?.photo;
  if (typeof photo !== "string" || !photo) {
    return { ok: false, error: "Send the photo as a JPEG, PNG or WebP data URL in `photo`." };
  }
  if (photo.length > MAX_PHOTO_CHARS)
    return { ok: false, error: "That photo is too large. Try a smaller one." };
  if (!PHOTO_PATTERN.test(photo)) {
    return { ok: false, error: "Send the photo as a JPEG, PNG or WebP data URL in `photo`." };
  }
  return { ok: true, photo };
}

const CONFIDENCE = ["high", "medium", "low"] as const;
const AGE_CLASSES = ["juvenile", "immature", "adult", "unknown"] as const;
const PLUMAGES = ["none", "first_year", "breeding", "non_breeding", "eclipse"] as const;
const QUALITIES = ["good", "fair", "poor"] as const;

const strings = (description: string, maxItems: number) => ({
  type: "array",
  items: { type: "string" },
  maxItems,
  description,
});

export const BIRD_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["bird_found", "image_quality", "image_issues", "species", "alternatives", "age"],
  properties: {
    bird_found: { type: "boolean", description: "True only if a real bird is visible in the photo." },
    image_quality: { type: "string", enum: QUALITIES },
    image_issues: strings(
      "Problems that limit identification: distance, blur, backlight, bird partly hidden.",
      4,
    ),
    species: {
      type: "object",
      additionalProperties: false,
      required: ["common_name", "scientific_name", "confidence", "field_marks"],
      properties: {
        common_name: { type: "string", description: "English name, or empty when no bird is visible." },
        scientific_name: { type: "string" },
        confidence: { type: "string", enum: CONFIDENCE },
        field_marks: strings("Features visible in this photo that point to the species.", 5),
      },
    },
    alternatives: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["common_name", "scientific_name", "distinguishing"],
        properties: {
          common_name: { type: "string" },
          scientific_name: { type: "string" },
          distinguishing: { type: "string", description: "How to tell it from the top pick." },
        },
      },
    },
    age: {
      type: "object",
      additionalProperties: false,
      required: ["age_class", "plumage", "confidence", "cues", "limits"],
      properties: {
        age_class: { type: "string", enum: AGE_CLASSES },
        plumage: { type: "string", enum: PLUMAGES },
        confidence: { type: "string", enum: CONFIDENCE },
        cues: strings("Visible plumage, bare-part or structural features the age class rests on.", 5),
        limits: { type: "string", description: "What this photo cannot show about age." },
      },
    },
  },
} as const;

export const BIRD_SYSTEM_PROMPT = `You are an expert field ornithologist identifying the bird in one photo for a phone app. Photos are usually taken in the San Francisco Bay Area, California, but do not force a local species if the bird is clearly something else.

Species:
- Identify the most likely species from what is visible. Use the English common name and the scientific name.
- confidence: high only when diagnostic features are clearly visible; medium when likely but a similar species is not ruled out; low when guessing.
- field_marks: the features you can actually see in this photo, not textbook marks you cannot see.
- alternatives: up to 3 similar species that the photo does not rule out, each with how to tell it apart. Empty when the identification is certain.
- If there is no real bird (no bird, a toy, a drawing), set bird_found to false, leave the names empty, and give no alternatives.
- If several birds are visible, describe the most prominent one.

Age (be honest about what a photo can show):
- Report an age class only: juvenile (in its first, juvenal plumage, often just out of the nest), immature (past juvenal plumage but not yet adult, including first-year and subadult birds), adult, or unknown.
- plumage: first_year for a bird in its first year after juvenal plumage, breeding or non_breeding for adults of species with seasonal plumages, eclipse for male ducks in eclipse, otherwise none.
- Never estimate an age in years, months or weeks. A photo shows plumage stage, not a birthday.
- cues: name the visible features the class rests on, such as gape flange, fluffy or downy feathers, short tail, spotted or streaked juvenal feathers, iris or bill color, molt limits, worn or fresh feathers, adult-type plumage pattern.
- If adults and young of this species look alike at this time of year, or the features that tell them apart are not visible, use unknown and say why in limits.
- confidence: how sure you are of the age class, separate from the species.

Write field marks, cues and limits as short plain phrases a non-birder understands.`;

const PRECISE_AGE = [
  /\b\d+(\.\d+)?\s*-?\s*(years?|yrs?|months?|mos?|weeks?|wks?|days?)\b/i,
  /\b(years?|months?|weeks?|days?)[\s-]+old\b/i,
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a couple of|a few|several)[\s-]+(years?|months?|weeks?)\b/i,
  /\baged?\s+(about|around|roughly|approximately|~)?\s*\d/i,
];

export function statesPreciseAge(text: string): boolean {
  return PRECISE_AGE.some((pattern) => pattern.test(text));
}

const DEFAULT_LIMITS = "A photo shows plumage stage, not an exact age.";
const UNKNOWN_LIMITS = "This photo doesn't show the features that separate age classes for this bird.";

function text(value: unknown, max = 160): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function list(value: unknown, maxItems: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of value) {
    const item = text(entry);
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length === maxItems) break;
  }
  return out;
}

function oneOf<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

function plumageFits(ageClass: AgeClass, plumage: Plumage): boolean {
  switch (plumage) {
    case "none":
      return true;
    case "first_year":
      return ageClass === "juvenile" || ageClass === "immature";
    case "breeding":
    case "non_breeding":
    case "eclipse":
      return ageClass === "adult";
    default: {
      const unhandled: never = plumage;
      return unhandled;
    }
  }
}

function normalizeAge(raw: unknown): BirdAge {
  const record = (raw ?? {}) as Record<string, unknown>;
  const cues = list(record.cues, 5).filter((cue) => !statesPreciseAge(cue));
  let ageClass = oneOf(record.age_class, AGE_CLASSES, "unknown");
  let plumage = oneOf(record.plumage, PLUMAGES, "none");
  let confidence: Confidence = oneOf(record.confidence, CONFIDENCE, "low");
  let limits = text(record.limits, 240);
  if (statesPreciseAge(limits)) limits = "";

  // An age class with nothing visible behind it is a guess.
  if (ageClass !== "unknown" && cues.length === 0) ageClass = "unknown";
  if (ageClass === "unknown") {
    plumage = "none";
    confidence = "low";
  }
  if (!plumageFits(ageClass, plumage)) plumage = "none";

  return {
    ageClass,
    plumage,
    confidence,
    cues,
    limits: limits || (ageClass === "unknown" ? UNKNOWN_LIMITS : DEFAULT_LIMITS),
  };
}

function normalizeSpecies(raw: unknown, quality: ImageQuality): BirdSpecies | null {
  const record = (raw ?? {}) as Record<string, unknown>;
  const commonName = text(record.common_name, 80);
  if (!commonName) return null;
  let confidence: Confidence = oneOf(record.confidence, CONFIDENCE, "low");
  if (quality === "poor" && confidence === "high") confidence = "medium";
  return {
    commonName,
    scientificName: text(record.scientific_name, 80),
    confidence,
    fieldMarks: list(record.field_marks, 5),
  };
}

function normalizeAlternatives(raw: unknown, top: BirdSpecies | null): BirdAlternative[] {
  if (!Array.isArray(raw)) return [];
  const topName = top?.commonName.toLowerCase();
  const out: BirdAlternative[] = [];
  for (const entry of raw) {
    const record = (entry ?? {}) as Record<string, unknown>;
    const commonName = text(record.common_name, 80);
    if (!commonName || commonName.toLowerCase() === topName) continue;
    if (out.some((alt) => alt.commonName.toLowerCase() === commonName.toLowerCase())) continue;
    out.push({
      commonName,
      scientificName: text(record.scientific_name, 80),
      distinguishing: text(record.distinguishing, 200),
    });
    if (out.length === 3) break;
  }
  return out;
}

export function normalizeBirdResult(raw: unknown): BirdId {
  if (!raw || typeof raw !== "object" || typeof (raw as { bird_found?: unknown }).bird_found !== "boolean") {
    throw new Error("Bird ID output does not match the schema");
  }
  const record = raw as Record<string, unknown>;
  const imageQuality = oneOf(record.image_quality, QUALITIES, "fair");
  const imageIssues = list(record.image_issues, 4);
  if (!record.bird_found) {
    return { birdFound: false, species: null, alternatives: [], age: null, imageQuality, imageIssues };
  }

  const species = normalizeSpecies(record.species, imageQuality);
  return {
    birdFound: true,
    species,
    alternatives: normalizeAlternatives(record.alternatives, species),
    age: normalizeAge(record.age),
    imageQuality,
    imageIssues,
  };
}

export async function identifyBird(photo: string): Promise<BirdId> {
  const raw = await xaiStructured({
    model: birdModel(),
    system: BIRD_SYSTEM_PROMPT,
    content: [
      { type: "input_image", image_url: photo, detail: "high" },
      { type: "input_text", text: "Identify this bird and its age class." },
    ],
    schemaName: "bird_id",
    schema: BIRD_SCHEMA as unknown as Record<string, unknown>,
    reasoningEffort: "low",
    timeoutMs: BIRD_ID_TIMEOUT_MS,
  });
  return normalizeBirdResult(raw);
}
