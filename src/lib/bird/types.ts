/** What bird mode shows for one photo. Shared by the server route and the UI. */

export type Confidence = "high" | "medium" | "low";

/** Age as a photo can show it: a class read from plumage and bare parts, never years. */
export type AgeClass = "juvenile" | "immature" | "adult" | "unknown";

export type Plumage = "none" | "first_year" | "breeding" | "non_breeding" | "eclipse";

export type ImageQuality = "good" | "fair" | "poor";

export interface BirdSpecies {
  commonName: string;
  scientificName: string;
  confidence: Confidence;
  /** What in the photo points to this species. */
  fieldMarks: string[];
}

export interface BirdAlternative {
  commonName: string;
  scientificName: string;
  /** How to tell it apart from the top pick. */
  distinguishing: string;
}

export interface BirdAge {
  ageClass: AgeClass;
  plumage: Plumage;
  confidence: Confidence;
  /** The visible features the age class rests on. */
  cues: string[];
  /** What the photo cannot show about age, in plain words. */
  limits: string;
}

export interface BirdId {
  birdFound: boolean;
  species: BirdSpecies | null;
  alternatives: BirdAlternative[];
  age: BirdAge | null;
  imageQuality: ImageQuality;
  imageIssues: string[];
}

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  high: "High confidence",
  medium: "Medium confidence",
  low: "Low confidence",
};

export function ageClassLabel(ageClass: AgeClass): string {
  switch (ageClass) {
    case "juvenile":
      return "Juvenile";
    case "immature":
      return "Immature";
    case "adult":
      return "Adult";
    case "unknown":
      return "Age unclear";
    default: {
      const unhandled: never = ageClass;
      return unhandled;
    }
  }
}

export function plumageLabel(plumage: Plumage): string | null {
  switch (plumage) {
    case "none":
      return null;
    case "first_year":
      return "first-year";
    case "breeding":
      return "breeding plumage";
    case "non_breeding":
      return "non-breeding plumage";
    case "eclipse":
      return "eclipse plumage";
    default: {
      const unhandled: never = plumage;
      return unhandled;
    }
  }
}

/** "Adult · breeding plumage", "Immature · first-year", "Juvenile", "Age unclear". */
export function ageLabel(age: Pick<BirdAge, "ageClass" | "plumage">): string {
  const plumage = plumageLabel(age.plumage);
  return plumage ? `${ageClassLabel(age.ageClass)} · ${plumage}` : ageClassLabel(age.ageClass);
}
