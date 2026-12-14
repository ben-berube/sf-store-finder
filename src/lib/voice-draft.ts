import type { CheckInReport } from "./types";
import type { VoiceExtraction } from "./voice-parse";

/** The pin form fields a voice note can fill. */
export interface VoiceDraftFields {
  name: string;
  status: CheckInReport | null;
  price: string;
  flavors: string[];
  notes: string;
}

export type HeardField = keyof VoiceDraftFields;

/**
 * Fills only what the note said and keeps everything else as it was. A store
 * name never replaces the name of the lead being verified, flavors are added to
 * any already picked, and notes are appended.
 */
export function applyVoiceToDraft(
  draft: VoiceDraftFields,
  extraction: VoiceExtraction,
  { linked }: { linked: boolean }
): { draft: VoiceDraftFields; heard: HeardField[] } {
  const next = { ...draft, flavors: [...draft.flavors] };
  const heard: HeardField[] = [];

  if (extraction.name && !linked) {
    next.name = extraction.name;
    heard.push("name");
  }
  if (extraction.status) {
    next.status = extraction.status;
    heard.push("status");
  }
  const notCarried = next.status === "not_carried";
  if (extraction.price && !notCarried) {
    next.price = extraction.price.range;
    heard.push("price");
  }
  if (extraction.flavors.length > 0 && !notCarried) {
    for (const flavor of extraction.flavors) {
      if (!next.flavors.includes(flavor)) next.flavors.push(flavor);
    }
    heard.push("flavors");
  }
  if (extraction.notes) {
    const existing = draft.notes.trim();
    next.notes = existing ? `${existing.replace(/[.,;\s]+$/, "")}, ${extraction.notes}` : extraction.notes;
    heard.push("notes");
  }

  return { draft: next, heard };
}
