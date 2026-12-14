import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fitWithin, visibleCrop } from "@/lib/bird/frame";
import { addToLog, parseLog, type BirdLogEntry } from "@/lib/bird/log";
import { parseAppMode } from "@/lib/bird/mode";
import { NO_TAPS, TAPS_TO_UNLOCK, TAP_GAP_MS, registerTap, type TapRun } from "@/lib/bird/taps";
import { ageLabel, type BirdId } from "@/lib/bird/types";

function tapAt(times: number[]) {
  let run: TapRun = NO_TAPS;
  return times.map((time) => {
    const result = registerTap(run, time);
    run = result.run;
    return result;
  });
}

describe("the Easter egg tap run", () => {
  it("unlocks on the fifth quick tap, with a hint from the third", () => {
    const results = tapAt([1000, 1300, 1600, 1900, 2200]);
    assert.equal(TAPS_TO_UNLOCK, 5);
    assert.deepEqual(
      results.map((result) => [result.unlocked, result.hint, result.remaining]),
      [
        [false, false, 4],
        [false, false, 3],
        [false, true, 2],
        [false, true, 1],
        [true, false, 0],
      ],
    );
    assert.deepEqual(results[4].run, NO_TAPS);
  });

  it("starts over after a pause, so ordinary taps never add up", () => {
    const slow = tapAt([0, 900, 1800, 2700, 3600, 4500, 5400]);
    assert.ok(slow.every((result) => !result.unlocked && result.run.count === 1));

    const broken = tapAt([0, 200, 400, 400 + TAP_GAP_MS + 1, 1400, 1600]);
    assert.deepEqual(
      broken.map((result) => result.run.count),
      [1, 2, 3, 1, 2, 3],
    );
    assert.ok(broken.every((result) => !result.unlocked));
  });

  it("accepts a tap exactly at the gap limit and ignores a clock that runs backwards", () => {
    assert.equal(registerTap({ count: 2, lastAt: 1000 }, 1000 + TAP_GAP_MS).run.count, 3);
    assert.equal(registerTap({ count: 2, lastAt: 1000 }, 900).run.count, 1);
  });

  it("reads only 'bird' as bird mode", () => {
    assert.equal(parseAppMode("bird"), "bird");
    for (const value of ["zap", "BIRD", null, undefined, 1, {}]) assert.equal(parseAppMode(value), "zap");
  });
});

describe("photo framing", () => {
  it("sends what a cover-fit preview shows on a portrait phone", () => {
    // 1920x1440 landscape frame in a 390x844 portrait view: full height, a center slice of the width.
    const crop = visibleCrop(1920, 1440, 390, 844, 1);
    assert.equal(crop.sh, 1440);
    assert.equal(crop.sw, Math.round(390 / (844 / 1440)));
    assert.equal(crop.sx, Math.round((1920 - 390 / (844 / 1440)) / 2));
    assert.equal(crop.sy, 0);
  });

  it("crops the center for digital zoom", () => {
    const one = visibleCrop(2000, 1000, 2000, 1000, 1);
    assert.deepEqual(one, { sx: 0, sy: 0, sw: 2000, sh: 1000 });
    const four = visibleCrop(2000, 1000, 2000, 1000, 4);
    assert.deepEqual(four, { sx: 750, sy: 375, sw: 500, sh: 250 });
    assert.deepEqual(visibleCrop(2000, 1000, 2000, 1000, 0.5), one);
  });

  it("scales photos down to the upload size but never up", () => {
    assert.deepEqual(fitWithin(4032, 3024, 1600), { width: 1600, height: 1200 });
    assert.deepEqual(fitWithin(3024, 4032, 1600), { width: 1200, height: 1600 });
    assert.deepEqual(fitWithin(800, 600, 1600), { width: 800, height: 600 });
  });
});

describe("age labels", () => {
  it("names the class and the plumage, never a number", () => {
    assert.equal(ageLabel({ ageClass: "adult", plumage: "breeding" }), "Adult · breeding plumage");
    assert.equal(ageLabel({ ageClass: "adult", plumage: "non_breeding" }), "Adult · non-breeding plumage");
    assert.equal(ageLabel({ ageClass: "adult", plumage: "eclipse" }), "Adult · eclipse plumage");
    assert.equal(ageLabel({ ageClass: "immature", plumage: "first_year" }), "Immature · first-year");
    assert.equal(ageLabel({ ageClass: "juvenile", plumage: "none" }), "Juvenile");
    assert.equal(ageLabel({ ageClass: "unknown", plumage: "none" }), "Age unclear");
  });
});

describe("field log", () => {
  const result: BirdId = {
    birdFound: true,
    species: {
      commonName: "Anna's Hummingbird",
      scientificName: "Calypte anna",
      confidence: "high",
      fieldMarks: [],
    },
    alternatives: [],
    age: null,
    imageQuality: "good",
    imageIssues: [],
  };
  const entry = (id: string, at: number): BirdLogEntry => ({
    id,
    at,
    thumb: "data:image/jpeg;base64,AA==",
    result,
  });

  it("keeps the newest entries first and caps the log", () => {
    let log: BirdLogEntry[] = [];
    for (let i = 0; i < 15; i++) log = addToLog(log, entry(`b${i}`, i));
    assert.equal(log.length, 12);
    assert.equal(log[0].id, "b14");
    assert.equal(log.at(-1)?.id, "b3");
    assert.deepEqual(
      addToLog(log, entry("b5", 99), 3).map((item) => item.id),
      ["b5", "b14", "b13"],
    );
  });

  it("drops stored entries that are not log entries", () => {
    assert.deepEqual(parseLog("nope"), []);
    assert.deepEqual(
      parseLog([entry("ok", 1), { id: "x" }, null, { ...entry("y", 2), result: {} }]).map((item) => item.id),
      ["ok"],
    );
  });
});
