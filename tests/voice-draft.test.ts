import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyVoiceToDraft, type VoiceDraftFields } from "@/lib/voice-draft";
import { EMPTY_EXTRACTION, type VoiceExtraction } from "@/lib/voice-parse";

const BLANK: VoiceDraftFields = { name: "", status: null, price: "", flavors: [], notes: "" };

const HEARD: VoiceExtraction = {
  ...EMPTY_EXTRACTION,
  name: "7-Eleven",
  locationHint: "Market",
  status: "in_stock",
  price: { range: "$7 - $8", amount: 7 },
  flavors: ["Cool Mint", "Citrus"],
  strength: "6mg",
  notes: "6mg",
};

describe("applying a voice note to the pin form", () => {
  it("fills every field the note gave", () => {
    const { draft, heard } = applyVoiceToDraft(BLANK, HEARD, { linked: false });
    assert.deepEqual(draft, {
      name: "7-Eleven",
      status: "in_stock",
      price: "$7 - $8",
      flavors: ["Cool Mint", "Citrus"],
      notes: "6mg",
    });
    assert.deepEqual(heard, ["name", "status", "price", "flavors", "notes"]);
  });

  it("leaves fields the note didn't mention exactly as they were", () => {
    const filled: VoiceDraftFields = {
      name: "Corner Market",
      status: "limited",
      price: "$9 - $10",
      flavors: ["Spearmint"],
      notes: "Cash only",
    };
    const { draft, heard } = applyVoiceToDraft(filled, EMPTY_EXTRACTION, { linked: false });
    assert.deepEqual(draft, filled);
    assert.deepEqual(heard, []);
  });

  it("keeps the name of the lead being verified", () => {
    const lead = { ...BLANK, name: "7-Eleven #2231" };
    const { draft, heard } = applyVoiceToDraft(lead, HEARD, { linked: true });
    assert.equal(draft.name, "7-Eleven #2231");
    assert.ok(!heard.includes("name"));
  });

  it("adds heard flavors to the ones already picked and appends notes", () => {
    const { draft } = applyVoiceToDraft(
      { ...BLANK, flavors: ["Citrus", "Coffee"], notes: "Behind the counter." },
      HEARD,
      { linked: false }
    );
    assert.deepEqual(draft.flavors, ["Citrus", "Coffee", "Cool Mint"]);
    assert.equal(draft.notes, "Behind the counter, 6mg");
  });

  it("does not fill price or flavors for a store that doesn't carry Zyn", () => {
    const { draft, heard } = applyVoiceToDraft(BLANK, { ...HEARD, status: "not_carried" }, { linked: false });
    assert.equal(draft.status, "not_carried");
    assert.equal(draft.price, "");
    assert.deepEqual(draft.flavors, []);
    assert.deepEqual(heard, ["name", "status", "notes"]);
  });

  it("does not mutate the draft it was given", () => {
    const original = { ...BLANK, flavors: ["Citrus"] };
    applyVoiceToDraft(original, HEARD, { linked: false });
    assert.deepEqual(original.flavors, ["Citrus"]);
  });
});
