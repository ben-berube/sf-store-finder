import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GROUP_TIERS, generateGroupCode, normalizeGroupCode, normalizeGroupName, tierFor } from "@/lib/groups";
import {
  LEGACY_CONTRIBUTOR,
  creditLabel,
  generateHandle,
  handleInitials,
  normalizeHandle,
  tokenFromHeader,
} from "@/lib/scouts";
import { parseBoughtFlavors } from "@/lib/visits";
import {
  GRID_FACTOR,
  assessVisit,
  estimateWalk,
  sfDayKey,
  summarizeMiles,
  weekStartKey,
} from "@/lib/walks";

const STORE = { lat: 37.7586, lng: -122.4189 };
const MINUTE = 60_000;

describe("scout handles and keys", () => {
  it("generates SF-flavored handles deterministically from the random source", () => {
    let seed = 0;
    const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const handle = generateHandle(random);
    assert.match(handle, /^\S+ .+ \d{2}$/);
    seed = 0;
    assert.equal(generateHandle(random), handle);
    assert.ok(normalizeHandle(handle).ok);
  });

  it("normalizes and validates handles", () => {
    assert.deepEqual(normalizeHandle("  Fog   Otter "), { ok: true, handle: "Fog Otter" });
    assert.deepEqual(normalizeHandle("Señora Niebla"), { ok: true, handle: "Señora Niebla" });
    assert.equal(normalizeHandle("ab").ok, false);
    assert.equal(normalizeHandle("a".repeat(25)).ok, false);
    assert.equal(normalizeHandle("-dash first").ok, false);
    assert.equal(normalizeHandle("<b>hi</b>").ok, false);
    assert.equal(normalizeHandle("YOU").ok, false);
    assert.equal(normalizeHandle(42).ok, false);
  });

  it("reads only well-formed bearer keys", () => {
    const key = "zap_" + "A".repeat(43);
    assert.equal(tokenFromHeader(`Bearer ${key}`), key);
    assert.equal(tokenFromHeader(`bearer   ${key}`), key);
    assert.equal(tokenFromHeader(key), null);
    assert.equal(tokenFromHeader("Bearer zap_short"), null);
    assert.equal(tokenFromHeader(null), null);
  });

  it("credits you, a handle, or the time before accounts", () => {
    assert.equal(creditLabel("a", "Fog Otter 12", "a"), "you");
    assert.equal(creditLabel("a", "Fog Otter 12", "b"), "Fog Otter 12");
    assert.equal(creditLabel(null, null, "b"), null);
    assert.equal(LEGACY_CONTRIBUTOR, "before scout accounts");
    assert.equal(handleInitials("Foggy Sea Lion 27"), "FS");
    assert.equal(handleInitials("karl"), "KA");
  });
});

describe("walk estimate", () => {
  const now = Date.UTC(2026, 11, 13, 20, 0);
  const halfMileNorth = { lat: STORE.lat + 0.5 / 69.05, lng: STORE.lng };

  it("multiplies the straight line by the street-grid factor 4/π", () => {
    const result = estimateWalk({ ...halfMileNorth, at: now - 20 * MINUTE }, STORE, now);
    assert.equal(result.walk, "counted");
    assert.ok(Math.abs(result.miles - 0.5 * GRID_FACTOR) < 0.01, String(result.miles));
    assert.ok(Math.abs(GRID_FACTOR - 1.2732) < 0.001);
  });

  it("refuses legs that are too fast, too long, too old or not a walk at all", () => {
    assert.equal(estimateWalk({ ...halfMileNorth, at: now - 5 * MINUTE }, STORE, now).walk, "too_fast");
    assert.equal(estimateWalk({ lat: STORE.lat + 3 / 69, lng: STORE.lng, at: now - 90 * MINUTE }, STORE, now).walk, "too_far");
    assert.equal(estimateWalk({ ...halfMileNorth, at: now - 121 * MINUTE }, STORE, now).walk, "too_old");
    assert.equal(estimateWalk({ ...STORE, at: now - 20 * MINUTE }, STORE, now).walk, "none");
    assert.equal(estimateWalk(null, STORE, now).walk, "none");
    assert.equal(estimateWalk({ ...halfMileNorth, at: now - 5 * MINUTE }, STORE, now).miles, 0);
  });

  it("never trusts a trip start from the future", () => {
    assert.equal(estimateWalk({ ...halfMileNorth, at: now + 60 * MINUTE }, STORE, now).walk, "too_fast");
  });

  it("requires the phone at the store, allowing for reported accuracy up to a cap", () => {
    const near = { lat: STORE.lat + 0.0018, lng: STORE.lng }; // ~200 m
    assert.equal(assessVisit(STORE, { ...near, accuracy: 10 }, null, now).atStore, false);
    assert.equal(assessVisit(STORE, { ...near, accuracy: 60 }, null, now).atStore, true);
    assert.equal(assessVisit(STORE, { lat: STORE.lat + 0.003, lng: STORE.lng, accuracy: 5000 }, null, now).atStore, false);
  });
});

describe("miles on the San Francisco calendar", () => {
  it("keys days in San Francisco time and starts weeks on Monday", () => {
    // 07:30 UTC on Dec 14 is 11:30 PM on Dec 13 in San Francisco.
    assert.equal(sfDayKey(Date.UTC(2026, 11, 14, 7, 30)), "2026-12-13");
    assert.equal(weekStartKey("2026-12-13"), "2026-12-07"); // a Sunday
    assert.equal(weekStartKey("2026-12-14"), "2026-12-14"); // a Monday
    assert.equal(weekStartKey("2027-01-01"), "2026-12-28");
  });

  it("rolls up today, this week and this year, and the last seven days", () => {
    const now = Date.UTC(2026, 11, 13, 22, 0); // Sunday Dec 13, 2 PM in SF
    const summary = summarizeMiles(
      [
        { created_at: "2026-12-13T18:00:00Z", miles: 0.5 },
        { created_at: "2026-12-14T07:30:00Z", miles: 0.25 }, // still Dec 13 in SF
        { created_at: "2026-12-08T18:00:00Z", miles: 1 }, // Tuesday this week
        { created_at: "2026-12-06T18:00:00Z", miles: 2 }, // last Sunday
        { created_at: "2026-02-01T18:00:00Z", miles: 3 },
        { created_at: "2025-12-31T18:00:00Z", miles: 9 }, // last year
        { created_at: "2026-12-13T19:00:00Z", miles: 0 },
      ],
      now
    );
    assert.equal(summary.day, 0.75);
    assert.equal(summary.week, 1.75);
    assert.equal(summary.year, 6.75);
    assert.deepEqual(
      summary.lastSeven.map((d) => [d.day, d.miles]),
      [
        ["2026-12-07", 0],
        ["2026-12-08", 1],
        ["2026-12-09", 0],
        ["2026-12-10", 0],
        ["2026-12-11", 0],
        ["2026-12-12", 0],
        ["2026-12-13", 0.75],
      ]
    );
  });

  it("counts a week that straddles New Year in the week, not in the new year", () => {
    const now = Date.UTC(2027, 0, 2, 20, 0); // Saturday Jan 2, 2027
    const summary = summarizeMiles(
      [
        { created_at: "2026-12-29T20:00:00Z", miles: 1 },
        { created_at: "2027-01-01T20:00:00Z", miles: 0.5 },
      ],
      now
    );
    assert.equal(summary.week, 1.5);
    assert.equal(summary.year, 0.5);
  });

  it("handles the daylight-saving change in San Francisco", () => {
    // Nov 1, 2026: clocks fall back. 08:30 UTC is 1:30 AM PST on Nov 1.
    assert.equal(sfDayKey(Date.UTC(2026, 10, 1, 8, 30)), "2026-11-01");
    assert.equal(sfDayKey(Date.UTC(2026, 10, 1, 6, 59)), "2026-10-31");
  });
});

describe("groups", () => {
  it("climbs the tiers and reports progress to the next", () => {
    assert.equal(tierFor(0).tier.name, "Loose Pouch");
    const mid = tierFor(200);
    assert.equal(mid.tier.name, "Fresh Tin");
    assert.equal(mid.next?.name, "Tin Stack");
    assert.equal(mid.toNext, 100);
    assert.equal(mid.progress, 0.5);
    const top = tierFor(99_999);
    assert.equal(top.tier, GROUP_TIERS[GROUP_TIERS.length - 1]);
    assert.equal(top.next, null);
    assert.equal(top.progress, 1);
  });

  it("makes readable join codes and accepts them typed loosely", () => {
    const code = generateGroupCode();
    assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.equal(normalizeGroupCode("abc-def"), "ABCDEF");
    assert.equal(normalizeGroupCode(" k7m 2pq "), "K7M2PQ");
    assert.equal(normalizeGroupCode("ABCDE0"), null);
    assert.equal(normalizeGroupCode("ABC"), null);
  });

  it("validates group names", () => {
    assert.deepEqual(normalizeGroupName("  Mission   Mints "), { ok: true, name: "Mission Mints" });
    assert.equal(normalizeGroupName("Fog & Friends!").ok, true);
    assert.equal(normalizeGroupName("ab").ok, false);
    assert.equal(normalizeGroupName("<img>").ok, false);
  });

  it("keeps bought flavors to the known list", () => {
    assert.deepEqual(parseBoughtFlavors(["citrus", "Citrus"]), { ok: true, value: "Citrus" });
    assert.deepEqual(parseBoughtFlavors([]), { ok: true, value: null });
    assert.equal(parseBoughtFlavors(["Mango"]).ok, false);
    assert.equal(parseBoughtFlavors("Citrus").ok, false);
  });
});
