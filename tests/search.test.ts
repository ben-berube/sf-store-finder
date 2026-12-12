import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bestScore, fuzzyScore, isDirectMatch, normalizeQuery } from "@/lib/search";

describe("palette search", () => {
  it("normalizes case, accents and punctuation", () => {
    assert.equal(normalizeQuery("  Bob's   Café & Deli "), "bob s cafe deli");
    assert.equal(normalizeQuery("$14+"), "$14+");
  });

  it("ranks exact, prefix, word-start, substring and loose matches in that order", () => {
    const exact = fuzzyScore("mission", "mission");
    const prefix = fuzzyScore("miss", "mission");
    const wordStart = fuzzyScore("mint", "cool mint");
    const substring = fuzzyScore("mint", "spearmint");
    const loose = fuzzyScore("msn", "mission");
    assert.ok(exact > prefix && prefix > wordStart && wordStart > substring && substring > loose);
    assert.ok(loose > 0);
    assert.equal(fuzzyScore("zzz", "mission"), 0);
  });

  it("matches every word of a multi-word query in any order", () => {
    assert.ok(fuzzyScore("market mission", "mission moon market") > 0);
    assert.equal(fuzzyScore("market castro", "mission moon market"), 0);
  });

  it("tells direct hits apart from scattered-letter matches", () => {
    assert.ok(isDirectMatch(fuzzyScore("frisco", "frisco wholesale")));
    assert.ok(!isDirectMatch(fuzzyScore("frisco", "reset map to all of san francisco")));

    // A substring found late in a secondary field is still a direct hit.
    const lateSubstring = bestScore("street", ["Corner Store", "1234 Twenty-Fourth Avenue Xstreet"]);
    assert.ok(lateSubstring > 0 && isDirectMatch(lateSubstring));

    const looseOnly = bestScore("frisco", ["Night Owl", "San Francisco"]);
    assert.ok(looseOnly > 0 && !isDirectMatch(looseOnly));
  });
});
